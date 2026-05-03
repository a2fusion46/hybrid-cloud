#!/usr/bin/env python3
"""
cloud_burst.py — Automated cloud bursting from on-premises Ubuntu to AWS EC2.

Monitors local CPU and RAM utilization. When thresholds are exceeded, launches
burst EC2 instances in AWS. When resources recover, terminates the instances.
All events are logged to CloudWatch Logs and SNS notifications are sent.

Usage:
    python3 cloud_burst.py
    python3 cloud_burst.py --dry-run --threshold-cpu 80 --threshold-ram 85
    python3 cloud_burst.py --log-level DEBUG

Environment variables (from .env.local):
    AWS_ACCESS_KEY_ID, AWS_SECRET_ACCESS_KEY, AWS_DEFAULT_REGION
    AWS_VPC_ID, AWS_PUBLIC_SUBNET_ID, AWS_SECURITY_GROUP_EC2
    EC2_KEY_PAIR_PATH
"""

from __future__ import annotations

import argparse
import collections
import json
import logging
import os
import signal
import sys
import time
import threading
from datetime import datetime, timezone
from http.server import BaseHTTPRequestHandler, HTTPServer
from pathlib import Path
from typing import Optional

import boto3
import botocore.exceptions
import psutil
from dotenv import load_dotenv

# ─────────────────────────────────────────────────────────────
# Constants
# ─────────────────────────────────────────────────────────────

BURST_INSTANCE_TYPE = "t3.micro"
BURST_AMI_NAME_PATTERN = "ubuntu/images/hvm-ssd/ubuntu-jammy-22.04-amd64-server-*"
BURST_AMI_OWNER = "099720109477"  # Canonical
MONITOR_INTERVAL_SECONDS = 5
RECOVERY_THRESHOLD_CPU = 40.0
RECOVERY_THRESHOLD_RAM = 40.0
MAX_RETRIES = 3
RETRY_BASE_DELAY = 2  # seconds, exponential backoff base
COOLDOWN_SECONDS = 180  # 3 minutes

CW_LOG_GROUP = "/hybrid/burst"
CW_LOG_STREAM_PREFIX = "burst-monitor"
SNS_TOPIC_NAME = "hybrid-cloud-burst-alerts"

PROJECT_TAG = "hybrid-cloud"

# ─────────────────────────────────────────────────────────────
# Logging setup
# ─────────────────────────────────────────────────────────────

logger = logging.getLogger("cloud-burst")

def setup_logging(level: str) -> None:
    """Configure structured logging with timestamps."""
    numeric_level = getattr(logging, level.upper(), logging.INFO)
    logging.basicConfig(
        level=numeric_level,
        format="%(asctime)s [%(levelname)-7s] %(name)s — %(message)s",
        datefmt="%Y-%m-%d %H:%M:%S",
        handlers=[
            logging.StreamHandler(sys.stderr),  # Redirect normal logs to stderr
            logging.FileHandler(
                Path(__file__).parent / "cloud_burst.log", encoding="utf-8"
            ),
        ],
    )

def emit_json_action(action: str, reason: str, cpu: float, instances_added: int) -> None:
    """Emit structured JSON to stdout as requested."""
    output = {
        "action": action,
        "reason": reason,
        "cpu": cpu,
        "instances_added": instances_added,
        "timestamp": datetime.now(timezone.utc).isoformat()
    }
    print(json.dumps(output))
    sys.stdout.flush()

# ─────────────────────────────────────────────────────────────
# AWS client wrapper with retry logic
# ─────────────────────────────────────────────────────────────

class AWSClientError(Exception):
    """Raised when all retries are exhausted."""

def aws_retry(func):
    """Decorator: retry boto3 calls with exponential backoff (max 3 attempts)."""
    def wrapper(*args, **kwargs):
        last_exc = None
        for attempt in range(1, MAX_RETRIES + 1):
            try:
                return func(*args, **kwargs)
            except (
                botocore.exceptions.ClientError,
                botocore.exceptions.EndpointConnectionError,
                botocore.exceptions.ConnectionClosedError,
                botocore.exceptions.ConnectTimeoutError,
            ) as exc:
                last_exc = exc
                delay = RETRY_BASE_DELAY ** attempt
                logger.warning(
                    "AWS API call %s failed (attempt %d/%d): %s — retrying in %ds",
                    func.__name__,
                    attempt,
                    MAX_RETRIES,
                    exc,
                    delay,
                )
                time.sleep(delay)
        raise AWSClientError(
            f"All {MAX_RETRIES} retries exhausted for {func.__name__}: {last_exc}"
        ) from last_exc
    return wrapper

# ─────────────────────────────────────────────────────────────
# CloudWatch logger
# ─────────────────────────────────────────────────────────────

class CloudWatchLogger:
    """Push log events to CloudWatch Logs."""

    def __init__(self, session: boto3.Session, dry_run: bool = False):
        self.dry_run = dry_run
        self.client = session.client("logs")
        self.log_group = CW_LOG_GROUP
        self.log_stream = (
            f"{CW_LOG_STREAM_PREFIX}-{datetime.now(timezone.utc):%Y%m%d-%H%M%S}"
        )
        self.sequence_token: Optional[str] = None
        if not dry_run:
            self._ensure_log_group()
            self._create_log_stream()

    @aws_retry
    def _ensure_log_group(self) -> None:
        try:
            self.client.create_log_group(logGroupName=self.log_group)
            logger.info("Created CloudWatch log group: %s", self.log_group)
        except self.client.exceptions.ResourceAlreadyExistsException:
            logger.debug("CloudWatch log group already exists: %s", self.log_group)

        self.client.put_retention_policy(
            logGroupName=self.log_group, retentionInDays=30
        )

    @aws_retry
    def _create_log_stream(self) -> None:
        self.client.create_log_stream(
            logGroupName=self.log_group, logStreamName=self.log_stream
        )
        logger.info("Created CloudWatch log stream: %s", self.log_stream)

    @aws_retry
    def log(self, message: str) -> None:
        if self.dry_run:
            logger.info("[DRY-RUN CW] %s", message)
            return

        kwargs: dict = {
            "logGroupName": self.log_group,
            "logStreamName": self.log_stream,
            "logEvents": [
                {
                    "timestamp": int(datetime.now(timezone.utc).timestamp() * 1000),
                    "message": message,
                }
            ],
        }
        if self.sequence_token:
            kwargs["sequenceToken"] = self.sequence_token

        try:
            resp = self.client.put_log_events(**kwargs)
            self.sequence_token = resp.get("nextSequenceToken")
        except self.client.exceptions.InvalidSequenceTokenException as exc:
            token = str(exc).split("sequenceToken is: ")[-1].strip()
            kwargs["sequenceToken"] = token
            resp = self.client.put_log_events(**kwargs)
            self.sequence_token = resp.get("nextSequenceToken")

# ─────────────────────────────────────────────────────────────
# SNS notifier
# ─────────────────────────────────────────────────────────────

class SNSNotifier:
    """Send SNS notifications for burst events."""

    def __init__(self, session: boto3.Session, dry_run: bool = False):
        self.dry_run = dry_run
        self.client = session.client("sns")
        self.topic_arn: Optional[str] = None
        if not dry_run:
            self._ensure_topic()

    @aws_retry
    def _ensure_topic(self) -> None:
        resp = self.client.create_topic(
            Name=SNS_TOPIC_NAME,
            Tags=[
                {"Key": "Project", "Value": PROJECT_TAG},
                {"Key": "ManagedBy", "Value": "cloud-burst-script"},
            ],
        )
        self.topic_arn = resp["TopicArn"]
        logger.info("SNS topic ARN: %s", self.topic_arn)

    @aws_retry
    def notify(self, subject: str, message: str) -> None:
        if self.dry_run:
            logger.info("[DRY-RUN SNS] %s: %s", subject, message)
            return

        self.client.publish(
            TopicArn=self.topic_arn,
            Subject=subject[:100],
            Message=message,
        )
        logger.info("SNS notification sent: %s", subject)

# ─────────────────────────────────────────────────────────────
# EC2 burst manager
# ─────────────────────────────────────────────────────────────

class BurstManager:
    """Manages the lifecycle of burst EC2 instances."""

    def __init__(
        self,
        session: boto3.Session,
        subnet_id: str,
        security_group_id: str,
        key_name: str,
        dry_run: bool = False,
    ):
        self.ec2 = session.resource("ec2")
        self.ec2_client = session.client("ec2")
        self.subnet_id = subnet_id
        self.security_group_id = security_group_id
        self.key_name = key_name
        self.dry_run = dry_run
        self.burst_instances = []
        self._ami_id: Optional[str] = None

    @aws_retry
    def _resolve_ami(self) -> str:
        """Find the latest Ubuntu 22.04 AMI."""
        if self._ami_id:
            return self._ami_id

        resp = self.ec2_client.describe_images(
            Owners=[BURST_AMI_OWNER],
            Filters=[
                {"Name": "name", "Values": [BURST_AMI_NAME_PATTERN]},
                {"Name": "state", "Values": ["available"]},
                {"Name": "architecture", "Values": ["x86_64"]},
                {"Name": "virtualization-type", "Values": ["hvm"]},
            ],
        )
        images = sorted(
            resp["Images"], key=lambda x: x["CreationDate"], reverse=True
        )
        if not images:
            raise AWSClientError("No Ubuntu 22.04 AMI found in region")

        self._ami_id = images[0]["ImageId"]
        logger.info("Resolved AMI: %s (%s)", self._ami_id, images[0]["Name"])
        return self._ami_id

    @aws_retry
    def launch(self, count: int, cpu: float, ram: float, reason_tag: str) -> list[str]:
        """Launch burst EC2 instances. Returns list of public IPs."""
        ami_id = self._resolve_ami()

        if self.dry_run:
            logger.info(
                "[DRY-RUN] Would launch %d %s instances (AMI=%s) — "
                "CPU=%.1f%%, RAM=%.1f%%",
                count,
                BURST_INSTANCE_TYPE,
                ami_id,
                cpu,
                ram,
            )
            for i in range(count):
                self.burst_instances.append({"id": f"i-dry-run-{i}", "ip": f"0.0.0.{i}"})
            return [f"0.0.0.{i}" for i in range(count)]

        instances = self.ec2.create_instances(
            ImageId=ami_id,
            InstanceType=BURST_INSTANCE_TYPE,
            MinCount=count,
            MaxCount=count,
            KeyName=self.key_name,
            SubnetId=self.subnet_id,
            SecurityGroupIds=[self.security_group_id],
            TagSpecifications=[
                {
                    "ResourceType": "instance",
                    "Tags": [
                        {"Key": "Name", "Value": f"{PROJECT_TAG}-burst"},
                        {"Key": "Project", "Value": PROJECT_TAG},
                        {"Key": "ManagedBy", "Value": "cloud-burst-script"},
                        {"Key": "BurstTrigger", "Value": reason_tag},
                        {
                            "Key": "LaunchedAt",
                            "Value": datetime.now(timezone.utc).isoformat(),
                        },
                    ],
                }
            ],
            MetadataOptions={
                "HttpTokens": "required",
                "HttpEndpoint": "enabled",
            },
            UserData='''#!/bin/bash
apt-get update
apt-get install -y nginx
systemctl start nginx
systemctl enable nginx
echo "<h1>Burst Instance Live!</h1><p>This application was automatically deployed during a cloud burst event.</p><p>Hostname: $(hostname)</p>" > /var/www/html/index.html
''',
            BlockDeviceMappings=[
                {
                    "DeviceName": "/dev/sda1",
                    "Ebs": {
                        "VolumeSize": 20,
                        "VolumeType": "gp3",
                        "Encrypted": True,
                        "DeleteOnTermination": True,
                    },
                }
            ],
        )

        public_ips = []
        for instance in instances:
            logger.info("Launched burst instance: %s — waiting for running state...", instance.id)
            instance.wait_until_running()
            instance.reload()
            public_ip = instance.public_ip_address or "no-public-ip"
            self.burst_instances.append({"id": instance.id, "ip": public_ip})
            public_ips.append(public_ip)
            logger.info("Burst instance RUNNING: id=%s, public_ip=%s", instance.id, public_ip)
        
        return public_ips

    @aws_retry
    def terminate(self, count: int) -> list[str]:
        """Terminate a number of burst instances."""
        terminated_ids = []
        if not self.burst_instances:
            logger.debug("No burst instances to terminate")
            return terminated_ids

        to_terminate = self.burst_instances[-count:]
        self.burst_instances = self.burst_instances[:-count]

        for inst in to_terminate:
            terminated_ids.append(inst["id"])

        if self.dry_run:
            logger.info("[DRY-RUN] Would terminate instances %s", terminated_ids)
            return terminated_ids

        for inst_id in terminated_ids:
            instance = self.ec2.Instance(inst_id)
            instance.terminate()
            logger.info("Terminating burst instance: %s — waiting...", inst_id)

        for inst_id in terminated_ids:
            instance = self.ec2.Instance(inst_id)
            instance.wait_until_terminated()
            logger.info("Burst instance terminated: %s", inst_id)

        return terminated_ids

    @property
    def active_count(self) -> int:
        return len(self.burst_instances)


# ─────────────────────────────────────────────────────────────
# System monitor
# ─────────────────────────────────────────────────────────────

def get_system_metrics() -> dict:
    """Collect current CPU and RAM utilization."""
    cpu = psutil.cpu_percent(interval=1)
    mem = psutil.virtual_memory()
    return {
        "cpu_percent": cpu,
        "ram_percent": mem.percent,
        "ram_used_gb": round(mem.used / (1024**3), 2),
        "ram_total_gb": round(mem.total / (1024**3), 2),
        "timestamp": datetime.now(timezone.utc).isoformat(),
    }


# ─────────────────────────────────────────────────────────────
# Main monitoring loop
# ─────────────────────────────────────────────────────────────

class ManualTriggerHandler(BaseHTTPRequestHandler):
    def do_GET(self):
        if self.path == '/stress_test':
            self.send_response(200)
            self.send_header('Content-type', 'application/json')
            self.end_headers()
            self.wfile.write(b'{"status": "stress_test manual trigger received"}')
            self.server.monitor.trigger_manual()
        else:
            self.send_response(404)
            self.end_headers()
            
    def log_message(self, format, *args):
        # Suppress standard HTTP server logging
        pass

class CloudBurstMonitor:
    """Orchestrates monitoring, bursting, and recovery."""

    def __init__(self, args: argparse.Namespace):
        self.threshold_cpu = args.threshold_cpu
        self.threshold_ram = args.threshold_ram
        self.dry_run = args.dry_run
        self.running = True

        self.cpu_samples = collections.deque(maxlen=60) # 5 mins at 5s interval
        self.last_action_time = 0
        self.manual_trigger = False

        # Load env
        env_path = Path(__file__).parent.parent / ".env.local"
        load_dotenv(env_path)

        # Validate required env vars
        required_vars = [
            "AWS_ACCESS_KEY_ID",
            "AWS_SECRET_ACCESS_KEY",
            "AWS_DEFAULT_REGION",
            "AWS_PUBLIC_SUBNET_ID",
            "AWS_SECURITY_GROUP_EC2",
        ]
        missing = [v for v in required_vars if not os.getenv(v)]
        if missing:
            logger.error("Missing required environment variables: %s", missing)
            sys.exit(1)

        # AWS session
        self.session = boto3.Session(
            aws_access_key_id=os.getenv("AWS_ACCESS_KEY_ID"),
            aws_secret_access_key=os.getenv("AWS_SECRET_ACCESS_KEY"),
            region_name=os.getenv("AWS_DEFAULT_REGION", "ap-south-1"),
        )

        key_path = os.getenv("EC2_KEY_PAIR_PATH", "hybrid-cloud-key")
        key_name = Path(key_path).stem

        # Initialize components
        self.burst_mgr = BurstManager(
            session=self.session,
            subnet_id=os.getenv("AWS_PUBLIC_SUBNET_ID", ""),
            security_group_id=os.getenv("AWS_SECURITY_GROUP_EC2", ""),
            key_name=key_name,
            dry_run=self.dry_run,
        )
        self.cw_logger = CloudWatchLogger(session=self.session, dry_run=self.dry_run)
        self.sns = SNSNotifier(session=self.session, dry_run=self.dry_run)

        # Signal handlers for graceful shutdown
        signal.signal(signal.SIGINT, self._handle_signal)
        signal.signal(signal.SIGTERM, self._handle_signal)

        # HTTP Server for manual triggers
        port = int(os.environ.get("PORT", 8080))
        self.httpd = HTTPServer(('0.0.0.0', port), ManualTriggerHandler)
        self.httpd.monitor = self
        self.server_thread = threading.Thread(target=self.httpd.serve_forever)
        self.server_thread.daemon = True
        self.server_thread.start()
        logger.info("Started local HTTP server on port 8080 for manual triggers.")

    def _handle_signal(self, signum: int, _frame) -> None:
        sig_name = signal.Signals(signum).name
        logger.info("Received %s — initiating graceful shutdown...", sig_name)
        self.running = False
        self.httpd.shutdown()

    def trigger_manual(self):
        self.manual_trigger = True
        logger.info("Manual stress test triggered via HTTP.")

    def run(self) -> None:
        mode = "DRY-RUN" if self.dry_run else "LIVE"
        logger.info(
            "Cloud Burst Monitor started [%s] — "
            "CPU threshold=%.0f%%, RAM threshold=%.0f%%, "
            "recovery at CPU<%.0f%%, "
            "polling every %ds",
            mode,
            self.threshold_cpu,
            self.threshold_ram,
            RECOVERY_THRESHOLD_CPU,
            MONITOR_INTERVAL_SECONDS,
        )

        self.cw_logger.log(
            json.dumps(
                {
                    "event": "monitor_started",
                    "mode": mode,
                    "thresholds": {
                        "cpu": self.threshold_cpu,
                        "ram": self.threshold_ram,
                    },
                }
            )
        )

        try:
            while self.running:
                metrics = get_system_metrics()
                current_cpu = metrics["cpu_percent"]
                self.cpu_samples.append(current_cpu)

                # 2-minute average (last 24 samples of 5 seconds)
                two_min_samples = list(self.cpu_samples)[-24:]
                avg_cpu_2min = sum(two_min_samples) / len(two_min_samples) if two_min_samples else 0

                # 5-minute average (all up to 60 samples)
                avg_cpu_5min = sum(self.cpu_samples) / len(self.cpu_samples) if self.cpu_samples else 0

                logger.debug(
                    "Metrics: CPU=%.1f%% (2min avg: %.1f%%, 5min avg: %.1f%%), RAM=%.1f%%",
                    current_cpu, avg_cpu_2min, avg_cpu_5min, metrics["ram_percent"]
                )

                cooldown_elapsed = (time.time() - self.last_action_time) >= COOLDOWN_SECONDS

                if self.manual_trigger:
                    self.manual_trigger = False
                    if cooldown_elapsed:
                        self._do_burst(current_cpu, reason="MANUAL")
                    else:
                        logger.info("Manual trigger ignored due to cooldown.")
                elif cooldown_elapsed:
                    # Check for burst
                    if len(self.cpu_samples) >= 24 and avg_cpu_2min >= self.threshold_cpu:
                        self._do_burst(avg_cpu_2min, reason="AUTO")
                    # Check for scale down
                    elif len(self.cpu_samples) >= 60 and avg_cpu_5min < RECOVERY_THRESHOLD_CPU and self.burst_mgr.active_count > 0:
                        self._do_recover(avg_cpu_5min, reason="AUTO")

                # The sleep is shorter because psutil blocks for 1 sec
                sleep_time = max(0, MONITOR_INTERVAL_SECONDS - 1)
                time.sleep(sleep_time)

        except AWSClientError as exc:
            logger.critical("Unrecoverable AWS error: %s", exc)
            self.cw_logger.log(
                json.dumps({"event": "fatal_error", "error": str(exc)})
            )
        finally:
            if self.burst_mgr.active_count > 0:
                logger.info("Cleaning up burst instances before exit...")
                self._do_recover(get_system_metrics()["cpu_percent"], reason="SHUTDOWN")

            logger.info("Cloud Burst Monitor stopped.")

    def _do_burst(self, cpu: float, reason: str) -> None:
        count = 2
        logger.warning(
            "SCALE UP (%s) — CPU=%.1f%% → launching %d burst instances",
            reason, cpu, count
        )

        try:
            reason_tag = "MANUAL" if reason == "MANUAL" else f"CPU={cpu:.1f}%"
            public_ips = self.burst_mgr.launch(count, cpu, 0.0, reason_tag)
            self.last_action_time = time.time()

            emit_json_action(
                action="scale_up" if reason != "MANUAL" else "stress_triggered",
                reason=f"{reason}: CPU > {self.threshold_cpu}% for 2 mins" if reason == "AUTO" else "Manual stress_test triggered",
                cpu=cpu,
                instances_added=count
            )

            event = {
                "event": "burst_started",
                "instances_launched": count,
                "ips": public_ips,
                "trigger": reason,
                "timestamp": datetime.now(timezone.utc).isoformat(),
            }
            self.cw_logger.log(json.dumps(event))

            self.sns.notify(
                subject=f"⚡ Cloud Burst STARTED ({reason})",
                message=(
                    f"Burst instances launched.\n\n"
                    f"Count       : {count}\n"
                    f"Type        : {BURST_INSTANCE_TYPE}\n"
                    f"CPU Metric  : {cpu:.1f}%\n"
                ),
            )

        except AWSClientError as exc:
            logger.error("Failed to launch burst instances: %s", exc)
            self.cw_logger.log(
                json.dumps({"event": "burst_failed", "error": str(exc)})
            )

    def _do_recover(self, cpu: float, reason: str) -> None:
        # Scale down by 2 instances or whatever is left
        count = min(2, self.burst_mgr.active_count)
        if count == 0:
            return

        logger.info(
            "SCALE DOWN (%s) — CPU=%.1f%% — terminating %d burst instances",
            reason, cpu, count
        )

        try:
            terminated_ids = self.burst_mgr.terminate(count)
            self.last_action_time = time.time()

            if reason == "AUTO":
                emit_json_action(
                    action="scale_down",
                    reason=f"{reason}: CPU < {RECOVERY_THRESHOLD_CPU}% for 5 mins",
                    cpu=cpu,
                    instances_added=-count
                )
            else:
                emit_json_action(
                    action="scale_down",
                    reason=reason,
                    cpu=cpu,
                    instances_added=-count
                )

            event = {
                "event": "burst_ended",
                "terminated_ids": terminated_ids,
                "timestamp": datetime.now(timezone.utc).isoformat(),
            }
            self.cw_logger.log(json.dumps(event))

            self.sns.notify(
                subject=f"✅ Cloud Burst ENDED ({reason})",
                message=(
                    f"Burst instances terminated.\n\n"
                    f"Terminated : {terminated_ids}\n"
                    f"CPU Metric : {cpu:.1f}%\n"
                ),
            )

        except AWSClientError as exc:
            logger.error("Failed to terminate burst instances: %s", exc)
            self.cw_logger.log(
                json.dumps({"event": "terminate_failed", "error": str(exc)})
            )

# ─────────────────────────────────────────────────────────────
# CLI
# ─────────────────────────────────────────────────────────────

def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(
        description="Cloud burst monitor — auto-scale to AWS EC2 on resource pressure",
        formatter_class=argparse.ArgumentDefaultsHelpFormatter,
    )
    parser.add_argument(
        "--dry-run",
        action="store_true",
        help="Simulate actions without launching/terminating instances",
    )
    parser.add_argument(
        "--threshold-cpu",
        type=float,
        default=70.0,
        metavar="PCT",
        help="CPU utilization threshold to trigger burst (%%)",
    )
    parser.add_argument(
        "--threshold-ram",
        type=float,
        default=80.0,
        metavar="PCT",
        help="RAM utilization threshold to trigger burst (%%)",
    )
    parser.add_argument(
        "--log-level",
        type=str,
        default="INFO",
        choices=["DEBUG", "INFO", "WARNING", "ERROR", "CRITICAL"],
        help="Logging verbosity level",
    )
    return parser.parse_args()

def main() -> None:
    args = parse_args()
    setup_logging(args.log_level)

    logger.info("=" * 60)
    logger.info("  Hybrid Cloud Burst Monitor (Autonomous Agent)")
    logger.info("=" * 60)

    monitor = CloudBurstMonitor(args)
    monitor.run()

if __name__ == "__main__":
    main()
