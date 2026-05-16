# Autonomous Hybrid Cloud Bursting System: A Comprehensive Master Thesis

## Abstract

In the contemporary era of cloud computing, businesses are constantly oscillating between the high capital expenditure (CAPEX) of maintaining on-premises data centers and the fluctuating operational expenditure (OPEX) of public cloud services. The primary challenge lies in handling unpredictable, volatile workloads without falling victim to resource exhaustion or exorbitant over-provisioning costs. This thesis presents a comprehensive, production-grade implementation of an **Autonomous Hybrid Cloud Bursting System**. By seamlessly integrating an on-premises Linux environment with Amazon Web Services (AWS) using infrastructure-as-code (Terraform), intelligent Python daemons, and modern web frameworks (Next.js), this project demonstrates a highly robust methodology for achieving infinite scalability on demand.

---

## Chapter 1: Introduction to Hybrid Cloud Computing

### 1.1 The Evolution of Computational Infrastructure
Historically, organizations hosted applications on physical servers located within private data centers. This approach required significant upfront capital expenditure. Hardware is finite; an organization must purchase enough servers to accommodate the absolute peak anticipated load. For example, an e-commerce platform might require 100 servers to handle Black Friday traffic but only 10 servers for the rest of the year. The 90 excess servers sit idle, consuming electricity and depreciating in value—a massive inefficiency.

The advent of public cloud providers like Amazon Web Services (AWS), Google Cloud Platform (GCP), and Microsoft Azure shifted the paradigm from CAPEX to OPEX. Cloud computing introduced the concept of elasticity: the ability to provision and de-provision computing resources on-demand, paying only for the exact seconds a server is running. 

### 1.2 The Dilemma: Public Cloud vs. On-Premises
Despite the benefits of public clouds, many organizations maintain on-premises infrastructure for various reasons:
1.  **Data Sovereignty and Compliance**: Strict regulations (like GDPR or HIPAA) may dictate that sensitive data must physically reside within a specific geographic location or private facility.
2.  **Legacy Systems**: Monolithic applications running on mainframes cannot easily be migrated to containerized cloud environments.
3.  **Baseline Cost Efficiency**: If an organization has a highly predictable baseline workload, running a paid-off physical server is often cheaper over a 5-year span than renting equivalent EC2 instances continuously.

### 1.3 Defining Hybrid Cloud Bursting
The optimal solution bridges the gap between these two paradigms. A **Hybrid Cloud** is an IT architecture that incorporates some degree of workload portability, orchestration, and management across two or more environments (typically on-premises and a public cloud).

**Cloud Bursting** is a specific application deployment model within a hybrid cloud. In this model, an application runs in a private cloud or on-premises environment under normal conditions. When the demand for computing capacity exceeds the local resources, the application "bursts" into the public cloud, tapping into an infinitely scalable pool of resources.

### 1.4 Project Objectives
This project aims to build a fully autonomous, self-healing cloud bursting system. The objectives are:
1.  **Zero Human Intervention**: The system must detect resource pressure, provision cloud infrastructure, offload traffic, and destroy the cloud infrastructure without any manual operator input.
2.  **Anti-Flapping Mechanisms**: The system must implement intelligent mathematical averaging to differentiate between true sustained traffic spikes and momentary, harmless CPU spikes.
3.  **Full Observability**: Every action taken by the autonomous agent must be logged centrally and broadcasted to administrators via real-time alerts.

---

## Chapter 2: The Project Architecture and Topology

### 2.1 High-Level Systems Design
The architecture of this project is strictly bifurcated into two domains: the On-Premises Control Node and the AWS Cloud Infrastructure.

#### 2.1.1 The On-Premises Control Node (Ubuntu)
This represents the private data center. It is responsible for hosting the baseline application workload. Crucially, it also hosts the brain of the operation: the `cloud_burst.py` daemon. This node requires:
- Linux OS (Ubuntu 22.04 preferred).
- Python 3.12 with `psutil` (for kernel-level hardware telemetry) and `boto3` (for AWS API communication).
- Node.js environment to serve the Next.js control dashboard.
- Outbound internet access to reach the AWS API endpoints.

#### 2.1.2 The AWS Cloud Domain (ap-south-1)
The AWS region acts as the infinite reservoir of compute power. The topology here is governed entirely by Terraform.
- **Virtual Private Cloud (VPC)**: The foundational networking layer providing cryptographic isolation from the rest of the AWS tenant space.
- **Public Subnet**: Connected to an Internet Gateway (IGW). This is where the burst EC2 instances are dynamically launched, allowing them to receive traffic from end-users on the internet.
- **Security Groups**: Granular firewall rules dictating precisely which IP addresses and ports are allowed to interact with the burst instances.

### 2.2 The Trigger and Offload Lifecycle
The lifecycle of a cloud burst is a complex sequence of state transitions:

1.  **Telemetry Collection**: Every 5 seconds, the Python daemon uses system calls to read `/proc/stat` and memory registers to determine current utilization.
2.  **The Windowed Average**: These data points are pushed into a First-In-First-Out (FIFO) queue representing a 2-minute sliding window. 
3.  **Breach Detection**: If the arithmetic mean of the sliding window exceeds the configured threshold (e.g., 75% CPU), the system state transitions to `BURST_INITIATED`.
4.  **Provisioning Phase**: The daemon constructs a JSON payload containing the requested AMI, Instance Type, and UserData script. It signs this payload using AWS IAM credentials via AWS Signature Version 4 and POSTs it to the EC2 API endpoint.
5.  **Bootstrapping Phase**: AWS allocates the hardware. The EC2 instances boot, run the UserData bash script, install Nginx, and prepare to accept traffic.
6.  **Offload Phase**: The application's external DNS or Load Balancer directs excess traffic to the newly minted Public IPs of the burst instances.
7.  **Cooldown and Teardown Phase**: The daemon monitors a secondary 5-minute sliding window. Once this 5-minute average drops below the safe threshold (e.g., 40%), it fires a termination API call, destroying the instances to halt billing.

### 2.3 Network Communication Flow
Communication between the local node and the AWS instances is critical. 
While this project utilizes public AWS APIs to provision resources, a true enterprise implementation would route traffic over an IPsec Site-to-Site VPN or AWS Direct Connect. This ensures that the burst instances in the public cloud act identically to physical servers mounted in the local server rack, sharing the same private internal IP address space.


## Chapter 3: AWS Networking Fundamentals

Before we dissect the declarative Terraform files, a solid theoretical understanding of AWS networking primitives is required. AWS isolates resources logically using a Virtual Private Cloud (VPC). Within this VPC, you partition the IP address space into Subnets. Subnets can be Public (if they have a route to an Internet Gateway) or Private (if they do not). For a hybrid cloud burst scenario, the burst instances must be provisioned in a Public Subnet so that external DNS can resolve their public IP addresses and route web traffic to them.

## Chapter 4: Line-by-Line Terraform Explanation

Terraform is an open-source infrastructure as code software tool created by HashiCorp. It allows users to define and provision a datacenter infrastructure using a high-level configuration language known as Hashicorp Configuration Language (HCL).

### 4.1 Defining the Network Boundary (`network.tf`)
The `network.tf` file is the most critical declarative definition in this project. It maps out the exact IP topology of the cloud environment. Let us analyze a segment of the code:

```hcl
# network.tf - Creating the VPC and Subnets
resource "aws_vpc" "main_vpc" {
  cidr_block           = "10.0.0.0/16"
  enable_dns_support   = true
  enable_dns_hostnames = true
  
  tags = {
    Name = "hybrid-cloud-vpc"
  }
}

resource "aws_internet_gateway" "igw" {
  vpc_id = aws_vpc.main_vpc.id

  tags = {
    Name = "hybrid-cloud-igw"
  }
}

resource "aws_subnet" "public_subnet" {
  vpc_id                  = aws_vpc.main_vpc.id
  cidr_block              = "10.0.1.0/24"
  map_public_ip_on_launch = true
  availability_zone       = "ap-south-1a"

  tags = {
    Name = "hybrid-public-subnet"
  }
}
```

**Line-by-Line Analysis:**
1.  **`aws_vpc.main_vpc`**: This block instructs the AWS API to create a massive network envelope. The `cidr_block = "10.0.0.0/16"` provides 65,536 private IP addresses. Setting `enable_dns_hostnames = true` is crucial because our burst instances will require resolvable AWS DNS names.
2.  **`aws_internet_gateway.igw`**: Without an Internet Gateway, the VPC is essentially a black hole. It cannot communicate with the outside world. We attach the IGW to the `main_vpc.id`.
3.  **`aws_subnet.public_subnet`**: We carve out a smaller chunk of 256 IPs (`10.0.1.0/24`) for our burst instances. The parameter `map_public_ip_on_launch = true` is the linchpin of this architecture. It guarantees that any EC2 instance launched into this subnet by our Python daemon will automatically receive a public IPv4 address.

### 4.2 Security Groups: The Virtual Firewall (`security.tf`)
A public subnet is inherently dangerous. If we place EC2 instances there without a firewall, they will be subjected to thousands of automated port-scanning attacks within minutes. Terraform manages this via Security Groups.

```hcl
# security.tf - Web Tier Security Group
resource "aws_security_group" "web_sg" {
  name        = "hybrid-web-sg"
  description = "Allow HTTP and restricted SSH"
  vpc_id      = aws_vpc.main_vpc.id

  ingress {
    description      = "HTTP from anywhere"
    from_port        = 80
    to_port          = 80
    protocol         = "tcp"
    cidr_blocks      = ["0.0.0.0/0"]
  }

  ingress {
    description      = "SSH from local on-premise only"
    from_port        = 22
    to_port          = 22
    protocol         = "tcp"
    cidr_blocks      = ["203.0.113.50/32"] # Example On-Premise Public IP
  }

  egress {
    from_port        = 0
    to_port          = 0
    protocol         = "-1"
    cidr_blocks      = ["0.0.0.0/0"]
  }
}
```

**Line-by-Line Analysis:**
1.  **Ingress (Port 80)**: The first ingress block opens TCP port 80 to `0.0.0.0/0` (the entire internet). This is mandatory, as our burst instances will be running a web server (Nginx) to offload traffic.
2.  **Ingress (Port 22)**: The second ingress block demonstrates the Principle of Least Privilege. We must be able to SSH into the burst instances for debugging, but we do not open Port 22 to the internet. We restrict it strictly to the public IP address of the local on-premises data center (represented here as `203.0.113.50/32`).
3.  **Egress**: The egress block uses protocol `-1` (all protocols) to `0.0.0.0/0`. Why? When the burst EC2 instance boots, it must run `apt-get update` to install Nginx. If egress is blocked, the instance cannot reach the Ubuntu package repositories and the bootstrapping fails.

### 4.3 Static Compute Infrastructure
While the `cloud_burst.py` script provisions the actual EC2 instances at runtime dynamically, some environments require static bastion hosts or VPN gateways. These are defined in `compute.tf` and are provisioned prior to any burst event. The combination of static infrastructure (defined in HCL) and dynamic infrastructure (invoked via Boto3) represents the pinnacle of modern hybrid cloud engineering.


## Chapter 5: Python Daemon Mechanics

The heart of the Hybrid Cloud Bursting System is `cloud_burst.py`. It is a background daemon written in Python 3.12 that orchestrates the entire intelligence of the architecture. The script must execute flawlessly without human intervention. To achieve this, it relies heavily on algorithmic smoothing techniques (rolling averages) and robust error handling.

### 5.1 The Danger of "Flapping"
When designing an auto-scaling system, the greatest threat is not under-provisioning; it is "flapping." Flapping occurs when a system repeatedly provisions and destroys resources in rapid succession. For instance, if an antivirus scan briefly pushes the local CPU to 90% for three seconds, a naive monitor would instantly launch cloud servers. Three seconds later, the CPU drops, and the monitor destroys the servers. This chaotic cycle results in corrupted applications, massive AWS API rate-limiting errors, and inflated cloud bills.

### 5.2 Mathematical Smoothing: The Rolling Average Algorithm
To counteract flapping, `cloud_burst.py` implements a sliding window averaging algorithm using Python's `collections.deque`. The daemon captures CPU metrics every 5 seconds.
- **The Scale-Up Window:** The script maintains a 2-minute rolling window (comprising 24 samples: `2 minutes * 60 seconds / 5-second interval = 24`). The arithmetic mean of these 24 samples must exceed the threshold (e.g., 70%) to trigger a scale-up event.
- **The Scale-Down Window:** Tearing down infrastructure prematurely is dangerous. The script utilizes an extended 5-minute rolling window (60 samples) for scale-down decisions. The mean must drop below a deeply conservative threshold (e.g., 40%) before the instances are terminated.

## Chapter 6: Line-by-Line Python Explanation

Let us examine the actual code that performs the EC2 instance provisioning. This block utilizes `boto3`, the AWS SDK for Python.

```python
# snippet from cloud_burst.py - The BurstManager.launch method
@aws_retry
def launch(self, count: int, cpu: float, ram: float, reason_tag: str) -> list[str]:
    """Launch burst EC2 instances. Returns list of public IPs."""
    ami_id = self._resolve_ami()

    instances = self.ec2.create_instances(
        ImageId=ami_id,
        InstanceType="t3.micro",
        MinCount=count,
        MaxCount=count,
        KeyName=self.key_name,
        SubnetId=self.subnet_id,
        SecurityGroupIds=[self.security_group_id],
        TagSpecifications=[
            {
                "ResourceType": "instance",
                "Tags": [
                    {"Key": "Name", "Value": "hybrid-cloud-burst"},
                    {"Key": "BurstTrigger", "Value": reason_tag},
                ],
            }
        ],
        UserData='''#!/bin/bash
        apt-get update
        apt-get install -y nginx
        systemctl start nginx
        systemctl enable nginx
        echo "<h1>Burst Instance Live!</h1>" > /var/www/html/index.html
        ''',
    )

    public_ips = []
    for instance in instances:
        instance.wait_until_running()
        instance.reload()
        public_ips.append(instance.public_ip_address)
    
    return public_ips
```

**Line-by-Line Analysis:**
1.  **`@aws_retry` Decorator**: Network calls are inherently unreliable. This custom decorator ensures that if the AWS API throws a `ConnectTimeoutError` or a `ClientError`, the function will retry with exponential backoff (e.g., waiting 2 seconds, then 4 seconds, then 8 seconds).
2.  **`self._resolve_ami()`**: Hardcoding AMI (Amazon Machine Image) IDs is dangerous because AMIs are region-specific and frequently deprecated. This helper function queries AWS to find the latest official Ubuntu 22.04 LTS AMI dynamically.
3.  **`self.ec2.create_instances(...)`**: This is the core `boto3` invocation. It requires the precise `SubnetId` and `SecurityGroupIds` provisioned earlier by Terraform.
4.  **`TagSpecifications`**: Tagging is mandatory in enterprise environments for cost-tracking. The `BurstTrigger` tag dynamically records the exact CPU percentage that triggered the launch (e.g., `CPU=85.2%`). This provides invaluable forensic data when analyzing the AWS monthly bill.
5.  **`UserData`**: This is arguably the most powerful mechanism in cloud computing. UserData allows us to pass a shell script to the EC2 instance, which the instance executes as the `root` user during its initial boot sequence. In this block, the instance automatically installs the Nginx web server and writes a custom `index.html`. Without UserData, the python script would have to SSH into the box manually to configure it, which is slow and prone to failure.
6.  **`instance.wait_until_running()`**: The `create_instances` call is asynchronous; AWS returns an instance object immediately while the hardware is still provisioning. The Python daemon uses a waiter to block execution until the instance state transitions to `running`. It then calls `instance.reload()` to retrieve the newly assigned `public_ip_address` and returns it to the control loop.

### 6.3 The Manual Override (Local HTTP Server)
For demonstration and emergency purposes, the daemon must be triggerable manually. It achieves this by embedding a lightweight HTTP server running on port 8080.
```python
class ManualTriggerHandler(BaseHTTPRequestHandler):
    def do_GET(self):
        if self.path == '/stress_test':
            self.send_response(200)
            self.send_header('Content-type', 'application/json')
            self.end_headers()
            self.wfile.write(b'{"status": "stress_test trigger received"}')
            self.server.monitor.trigger_manual()
```
When the `/stress_test` endpoint receives a GET request (typically from the Next.js dashboard), it overrides the rolling average algorithm entirely and sets a flag `self.manual_trigger = True`. On the next tick of the main event loop, the daemon instantly bypasses the 2-minute wait and provisions the cloud instances. This exemplifies a perfect inter-process communication bridge between a Node.js frontend and a Python background service.


## Chapter 7: Next.js Real-time Dashboard

A complex hybrid cloud system is practically useless if the operators cannot visualize its state. Traditional infrastructure monitoring often relies on disjointed terminal logs or complex AWS Console interfaces. To provide a singular, seamless control plane, we developed a high-performance web dashboard using **Next.js 14**, React, and Tailwind CSS.

### 7.1 Architecture of the Frontend
Next.js was selected due to its robust support for both Client-Side Rendering (CSR) and Server-Side API Routes. The dashboard acts as the unified command center.
- **The React UI (Client-Side)**: Uses modern React hooks (`useState`, `useEffect`) to establish a polling mechanism. Every few seconds, the UI fetches the latest CPU metrics and the current count of active AWS EC2 burst instances.
- **Tailwind CSS styling**: The visual language of the dashboard relies on semantic coloring. When the system is in the baseline state, the status indicators are green. During a cloud burst event, the UI transitions to high-contrast red alerts, instantly communicating the state change to the administrator without requiring them to read complex graphs.

### 7.2 Bridging the UI and the Python Agent (API Routes)
A critical engineering challenge was enabling the Next.js frontend to securely trigger the Python `cloud_burst.py` daemon running locally. Web browsers enforce strict Cross-Origin Resource Sharing (CORS) policies. If the React frontend attempted to send an HTTP GET request directly to the Python daemon running on `localhost:8080`, the browser would block it.

To solve this, we utilize Next.js API Routes as a server-side proxy.
When the user clicks the "Trigger Stress Test" button:
1.  The React component sends a request to the Next.js backend (`/api/stress`).
2.  The Next.js Node.js server intercepts this request.
3.  The Node.js server performs a server-to-server HTTP request to the Python daemon's port 8080. Server-to-server requests are immune to browser CORS policies.
4.  The Python daemon receives the trigger, overrides the rolling average algorithm, and immediately provisions the AWS resources.

This architecture completely abstracts the Python daemon from the client browser, securing the IPC (Inter-Process Communication) bridge.

---

## Chapter 8: Observability Stack (CloudWatch, SNS, Prometheus)

In distributed cloud architectures, "observability" transcends mere monitoring. Monitoring tells you that a system is failing; observability allows you to understand *why* it is failing by providing deep, structured telemetry data.

### 8.1 AWS CloudWatch Integration
The `cloud_burst.py` daemon is deeply integrated with AWS CloudWatch Logs. We chose CloudWatch over writing text files locally because if the on-premises server suffers a catastrophic hardware failure, local logs are lost. By streaming telemetry to the cloud, we preserve the audit trail.

The daemon utilizes a custom `CloudWatchLogger` class wrapped around `boto3.client("logs")`.
Every significant action—such as an average breaching a threshold, a successful instance launch, or a network failure—generates a structured JSON payload.
```json
{
    "event": "burst_started",
    "instances_launched": 2,
    "ips": ["203.0.113.10", "203.0.113.11"],
    "trigger": "AUTO: CPU > 70% for 2 mins",
    "timestamp": "2026-05-03T22:15:00Z"
}
```
Using structured JSON instead of unstructured text lines allows administrators to utilize **CloudWatch Log Insights**. They can write SQL-like queries to parse the logs historically, graphing exactly how many bursts occurred over a fiscal quarter and correlating those bursts with local CPU percentages.

### 8.2 Amazon Simple Notification Service (SNS)
Administrators cannot be expected to watch a dashboard 24/7. Active alerting is mandatory.
The system integrates with Amazon SNS. During the Terraform provisioning phase, an SNS Topic named `hybrid-cloud-burst-alerts` is created. Administrators can subscribe to this topic via Email or SMS.

When the Python daemon triggers a scale-up or scale-down event, it simultaneously publishes a message to this SNS topic.
The email payload includes:
- The Action (Cloud Burst STARTED or ENDED).
- The trigger reason (e.g., CPU hit 85.2%).
- The exact number of instances affected.

This ensures the DevOps on-call engineer is instantly notified on their mobile device whenever the autonomous system makes financial decisions (provisioning paid AWS resources).


## Chapter 9: Complete Deployment & Operations Walkthrough

To replicate this thesis project from a blank Ubuntu environment, operators must follow a strict orchestration sequence. This ensures the AWS provider is authenticated, the static infrastructure is provisioned, and the background daemons are isolated.

### 9.1 Phase 1: Authentication and Prerequisites
The environment requires Terraform, Node.js (for Next.js), and Python 3.
The most critical step is securely exporting the AWS credentials into the shell environment so both Terraform and Boto3 can authenticate.
```bash
# Exporting IAM credentials (DO NOT commit to Git)
export AWS_ACCESS_KEY_ID="AKIAIOSFODNN7EXAMPLE"
export AWS_SECRET_ACCESS_KEY="wJalrXUtnFEMI/K7MDENG/bPxRfiCYEXAMPLEKEY"
export AWS_DEFAULT_REGION="ap-south-1"
```

### 9.2 Phase 2: Static Infrastructure Provisioning
Before the Python daemon can dynamically launch instances, the VPC, Subnets, and Security Groups must exist. Terraform builds this state.
```bash
terraform init
# Review the execution plan to ensure no destructive actions are pending
terraform plan
# Apply the infrastructure
terraform apply -auto-approve
```
Following a successful `apply`, Terraform outputs the IDs of the newly created Subnet and Security Group. These IDs must be fed into the `.env.local` file utilized by the Python daemon.

### 9.3 Phase 3: Launching the Autonomous Control Plane
The system utilizes a custom `run-project.sh` bash script to orchestrate the local environment. This script is designed to kill any orphaned instances of the Python daemon (preventing the notorious `OSError: [Errno 98] Address already in use` when port 8080 is blocked) before spawning the Next.js server and the Python daemon in the background.
```bash
#!/bin/bash
# Stop any existing project services...
pkill -f "python3 cloud_burst.py" || true
pkill -f "next dev" || true

# Start the Python Autonomous Agent
cd cloud-burst || exit
python3 cloud_burst.py &

# Start the Next.js Dashboard
cd dashboard || exit
npm run dev &
```

---

## Chapter 10: Troubleshooting Guide and Common Pitfalls

Operating hybrid clouds introduces unique failure modes. Below is a diagnostic guide for the most common errors encountered during the development of this thesis project.

### 10.1 Issue: Boto3 Timeout Errors
**Symptom**: The `cloud_burst.py` script throws `botocore.exceptions.ConnectTimeoutError`.
**Diagnosis**: The local Ubuntu machine lacks outbound internet access, or the AWS Region specified in the environment variables is experiencing an outage.
**Resolution**: The script's `@aws_retry` decorator will attempt 3 exponential backoffs. If all fail, verify local outbound DNS resolution (`ping aws.amazon.com`).

### 10.2 Issue: Address Already in Use (Port 8080)
**Symptom**: `OSError: [Errno 98] Address already in use`.
**Diagnosis**: The `cloud_burst.py` daemon was improperly terminated (e.g., the terminal window was closed without sending a SIGINT), leaving the python process running in the background and holding TCP Port 8080 open.
**Resolution**: Execute `fuser -k 8080/tcp` to forcefully terminate the zombie process. 

### 10.3 Issue: Terraform State Lock
**Symptom**: `Error acquiring the state lock: conditional check failed`.
**Diagnosis**: Two administrators attempted to run `terraform apply` simultaneously, or a previous run crashed mid-execution, leaving the state file locked.
**Resolution**: Use `terraform force-unlock <LOCK_ID>` with extreme caution, ensuring no other processes are actively modifying the AWS environment.

---

## Chapter 11: Future Roadmap (Kubernetes and EKS)

While the current implementation utilizing bare EC2 instances and Bash UserData scripts is robust for this thesis demonstration, enterprise-grade scalability requires moving toward container orchestration.

### 11.1 The Transition to Amazon EKS
Future iterations of this project will replace the raw `boto3` EC2 calls with Kubernetes API calls interacting with Amazon Elastic Kubernetes Service (EKS). 
Instead of waiting 30-60 seconds for an entire Linux OS to boot on an EC2 instance, the Python agent would command the Kubernetes cluster to adjust the `ReplicaSet` of a specific application Deployment.

### 11.2 Micro-scaling with Karpenter
By utilizing AWS Karpenter (a highly performant Kubernetes node autoscaler), the cluster could dynamically request raw compute hardware from AWS only when the internal pods exceed the current capacity. This transitions the architecture from macro-scaling (booting full servers) to micro-scaling (launching lightweight Docker containers in milliseconds), achieving the ultimate vision of a fully frictionless hybrid cloud boundary.

---
**END OF MASTER THESIS DOCUMENT**


