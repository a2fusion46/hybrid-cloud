# 🌩️ Hybrid Cloud Bursting Infrastructure — Detailed Working

This document provides a comprehensive technical breakdown of the Hybrid Cloud Infrastructure project, explaining how the on-premises environment integrates with AWS to provide automated scalability, secure connectivity, and full-stack observability.

---

## 🏗️ Architecture Overview

The system bridges a local Ubuntu environment (On-Premises) with a dedicated AWS Virtual Private Cloud (VPC).

```mermaid
graph TD
    subgraph "On-Premises (Ubuntu Host)"
        A[Burst Monitor Daemon] -->|psutil| B(System Resources)
        C[Node Exporter] -->|metrics| D[Prometheus]
        E[Next.js Dashboard] -->|API| F[AWS SDK / Boto3]
    end

    subgraph "Connectivity"
        G[IPsec VPN Tunnel] <--> H[AWS VPN Gateway]
    end

    subgraph "AWS Cloud (ap-south-1)"
        I[VPC 10.0.0.0/16]
        I --> J[Public Subnet]
        I --> K[Private Subnet]
        J --> L[Burst EC2 Instance]
        K --> M[RDS MySQL Instance]
        K --> N[S3 Storage]
    end

    F -->|Launch/Terminate| L
    D -->|Scrape| L
    D -->|Scrape| M
    D -->|Scrape| G
```

---

## ⚙️ Core Components

### 1. Automated Cloud Bursting (`/cloud-burst`)
The "brains" of the project is a Python-based monitor (`cloud_burst.py`) that implements the following logic:

*   **Metric Collection**: Uses `psutil` to sample CPU and RAM utilization every 30 seconds.
*   **Threshold Trigger**: 
    *   **Burst**: If CPU > 75% or RAM > 80%, it triggers an EC2 launch.
    *   **Recover**: If CPU < 40% AND RAM < 40%, it triggers instance termination.
*   **AWS Integration**: Uses `boto3` to provision `t3.micro` instances dynamically with predefined Security Groups and SSH keys.
*   **Logging & Alerts**:
    *   **CloudWatch Logs**: All events are pushed to `/hybrid/burst` log group.
    *   **SNS**: Email/SMS notifications are sent for "Burst Started" and "Burst Ended" events.

### 2. Infrastructure as Code (`/*.tf`)
The entire AWS environment is managed via Terraform for reproducibility:
*   **`network.tf`**: Provisions VPC, Subnets (Public/Private), Internet Gateway, and Route Tables.
*   **`vpn.tf`**: Sets up the Customer Gateway and VPN Connection for hybrid connectivity.
*   **`database.tf`**: Configures a Multi-AZ RDS MySQL instance.
*   **`security.tf`**: Implements fine-grained Security Group rules (e.g., allowing local IP access to RDS).

### 3. Monitoring & Observability (`/monitoring`)
A robust stack running in Docker containers:
*   **Prometheus**: The central metrics engine. It scrapes:
    *   **Host Metrics**: Via `node_exporter` on the local machine.
    *   **AWS Metrics**: Via `cloudwatch_exporter`.
    *   **Health Probes**: Via `blackbox_exporter` (testing VPN latency and RDS availability).
*   **Grafana**: Provides visual dashboards for historical analysis.
*   **Alertmanager**: Handles critical alerts (e.g., VPN Tunnel Down).

### 4. Hybrid Connectivity
*   **VPN Configuration**: Secure IPsec tunnel ensures that the local host can communicate with AWS resources (like RDS) using private IP addresses.
*   **DNS Resolution**: Configured to allow local applications to resolve AWS internal endpoints.

### 5. Control Panel (`/dashboard`)
A modern Next.js application providing:
*   **Real-time Status**: Live CPU/RAM gauges.
*   **Tunnel Health**: Visual indicator of VPN status.
*   **Active Bursts**: Lists all currently running EC2 instances launched by the monitor.

---

## 🔄 Lifecycle of a Burst Event

1.  **Pressure**: A heavy load is applied to the local Ubuntu server.
2.  **Detection**: The `cloud_burst.py` daemon detects a threshold breach (e.g., 85% CPU).
3.  **Burst**:
    *   Script calls `ec2.create_instances()`.
    *   AWS provisions a new instance in the Public Subnet.
    *   SNS sends a "⚡ Cloud Burst STARTED" notification.
4.  **Offloading**: Workload can now be distributed to the cloud instance (via the VPN or Public IP).
5.  **Cool Down**: The local workload finishes, and usage drops to 30%.
6.  **Termination**: 
    *   Script detects recovery.
    *   Calls `instance.terminate()`.
    *   SNS sends a "✅ Cloud Burst ENDED" notification.

---

## 🛡️ Security Implementation
*   **Encryption**: All data in transit moves through the encrypted VPN tunnel. RDS and S3 use AES-256 encryption at rest.
*   **Least Privilege**: IAM roles and Security Groups are configured to allow only necessary traffic (e.g., Port 3306 for MySQL, Port 22 for SSH from local IP).
*   **Hardening**: Ubuntu host and EC2 instances are hardened using automated security scripts found in the `/security` directory.

---

## 🛠️ Usage Summary

*   **Start Infrastructure**: `terraform apply`
*   **Start Monitor**: `python3 cloud_burst/cloud_burst.py`
*   **Start Dashboard**: `cd dashboard && npm run dev`
*   **Start Monitoring**: `cd monitoring && docker-compose up -d`
