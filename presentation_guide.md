---
title: "Autonomous Hybrid Cloud Bursting System"
author: "Project Presentation Guide"
---

# Autonomous Hybrid Cloud Bursting & Monitoring Dashboard
**Project Presentation & Demonstration Guide**

---

## 1. Project Overview & Architecture

### What is this project?
This project is an **Autonomous Hybrid Cloud Bursting System**. It monitors local infrastructure, and when local resources are constrained (under high stress), it automatically provisions and scales resources into a public cloud environment (Cloud Bursting). Once the stress subsides, it gracefully scales down to save costs. 

### Key Components:
1. **Next.js Dashboard (Frontend)**: A modern, real-time web interface that monitors the status of the hybrid cloud environment and provides a "Stress Test" override button.
2. **Autonomous Cloud Agent (`cloud_burst.py`)**: The "brain" of the operation. It runs as a background daemon, monitoring CPU metrics and managing the cloud infrastructure. It uses advanced rolling average metrics (2-minute for scaling up, 5-minute for scaling down) to prevent rapid, unstable fluctuations (flapping).
3. **Infrastructure as Code (Terraform)**: Handles the actual provisioning of the cloud resources when a burst is triggered.
4. **Local HTTP Server**: Embedded within the Python agent, allowing external triggers (like our Next.js dashboard) to safely force a cloud burst for demonstration or manual override purposes.

### Deep Dive: How the Local Environment Connects with AWS
To understand how our local environment triggers and controls AWS, we need to look at the chain of command:
1. **Local Telemetry Collection**: The Python agent (`cloud_burst.py`) runs directly on the local machine (our simulated "on-premise" server). It constantly queries the local OS for CPU usage.
2. **The Decision Engine**: When the local Python agent determines that the 2-minute CPU average has exceeded our threshold, it decides a "Cloud Burst" is required.
3. **Triggering the Cloud API (Terraform)**: The local agent does not communicate with AWS directly. Instead, it executes local **Terraform CLI commands** (e.g., `terraform apply -auto-approve`).
4. **AWS API Communication**: Terraform uses the AWS Provider plugin, which reads our securely stored AWS IAM credentials (access keys). Terraform then sends authenticated HTTPS API requests over the internet to AWS (specifically to the EC2 service or Auto Scaling Groups).
5. **Resource Provisioning**: AWS receives these API requests and provisions the requested infrastructure (like an EC2 instance) within our designated Virtual Private Cloud (VPC). 
6. **State Synchronization**: Terraform records the new AWS infrastructure details in its local `terraform.tfstate` file. The Python agent is aware of this successful execution, and the Next.js Dashboard visualizes this state to confirm that the AWS resources are live, officially bridging the local on-premise system with the remote AWS cloud environment.

---

## 2. Step-by-Step Demonstration Plan

Follow this sequence during your Zoom meeting to showcase the project perfectly.

### Step 1: Introduce the Dashboard (The "Normal" State)
- **Action**: Open the Next.js Dashboard in your browser.
- **Talking Points**: 
  - "Here is the monitoring dashboard built with Next.js."
  - "Currently, the system is in its baseline state. It's monitoring the local server, and our cloud resource usage is at 0 to minimize costs."

### Step 2: Explain the Autonomous Agent (The "Brain")
- **Action**: Show your IDE with the `cloud_burst.py` code open.
- **Talking Points**:
  - "This Python agent continuously monitors system health."
  - "It uses a **2-minute rolling average** for scaling up. This prevents false alarms from sudden, momentary CPU spikes."
  - "It uses a **5-minute rolling average** for scaling down, ensuring the system is genuinely stable before tearing down the cloud resources."
  - "It also outputs structured JSON logs for perfect observability."

### Step 3: Trigger the Stress Test (The Burst)
- **Action**: Go back to the Dashboard and click the **"Stress"** button.
- **Talking Points**:
  - "To demonstrate the burst without waiting for a real traffic spike, I've built a manual override."
  - "When I click 'Stress', the dashboard sends an HTTP request to the local server running inside our Python agent."

### Step 4: Show the Agent Logs & Automation in Action
- **Action**: Open the terminal where your Python agent is running.
- **Talking Points**:
  - "As you can see in the logs, the agent received the manual trigger."
  - "It's now executing Terraform commands autonomously to provision cloud resources."
  - *(Point to the JSON logs indicating the transition from Local -> Cloud Bursting)*.

### Step 5: Explain the Scale-Down Process
- **Action**: Explain what happens next (you don't need to wait 5 minutes on the call).
- **Talking Points**:
  - "Once the stress is over, the agent will monitor the CPU."
  - "After maintaining a low average for 5 solid minutes, it will automatically run `terraform destroy` to tear down the cloud infrastructure."
  - "This ensures we only pay for cloud resources exactly when we need them."

---

## 3. Potential Questions from your Mentor (and how to answer them)

**Q: Why did you use rolling averages instead of instant CPU checks?**
*A: "If we used instant checks, a 5-second CPU spike would trigger a massive cloud deployment, and dropping back down would destroy it. This causes 'flapping' and wastes money. The 2-minute average ensures we only scale when there's sustained load."*

**Q: How does the Next.js frontend talk to the Python backend?**
*A: "The Python agent runs a lightweight `http.server` on a dedicated port (like 8080). The Next.js API routes send a POST request to this local endpoint when the Stress button is clicked, acting as an inter-process communication bridge."*

**Q: What happens if the Terraform script fails?**
*A: "The Python script is designed to catch subprocess errors and log them. It will retry or gracefully fail without crashing the whole monitoring daemon."*

---

## Final Tips for the Zoom Call:
- Have your terminal running `npm run dev` in one tab and your Python agent running in another tab *before* the meeting starts.
- Make sure Terraform is initialized (`terraform init`) and ready to go.
- Speak slowly and guide your mentor's eyes to the screen ("If you look at the terminal here...").
