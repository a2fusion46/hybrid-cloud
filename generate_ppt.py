from pptx import Presentation
from pptx.util import Inches, Pt
from pptx.enum.text import PP_ALIGN

prs = Presentation()

# Title Slide
slide = prs.slides.add_slide(prs.slide_layouts[0])
title = slide.shapes.title
subtitle = slide.placeholders[1]
title.text = "Hybrid Cloud Infrastructure & Control Panel"
subtitle.text = "System Architecture and Project Overview"

# Slide 1: Project Overview
slide = prs.slides.add_slide(prs.slide_layouts[1])
title = slide.shapes.title
body = slide.placeholders[1]
title.text = "Project Overview"
tf = body.text_frame
tf.text = "A robust production-ready hybrid cloud environment connecting on-premises infrastructure with AWS."
p = tf.add_paragraph()
p.text = "Key Objectives:"
p.level = 0
p = tf.add_paragraph()
p.text = "Seamless integration between local Ubuntu servers and AWS via IPsec VPN."
p.level = 1
p = tf.add_paragraph()
p.text = "Automated Cloud Bursting for handling peak loads."
p.level = 1
p = tf.add_paragraph()
p.text = "Comprehensive observability stack (Prometheus, Grafana, Alertmanager)."
p.level = 1
p = tf.add_paragraph()
p.text = "Centralized Management Dashboard (Next.js 14)."
p.level = 1

# Slide 2: High-Level Architecture
slide = prs.slides.add_slide(prs.slide_layouts[1])
title = slide.shapes.title
body = slide.placeholders[1]
title.text = "High-Level Architecture"
tf = body.text_frame
tf.text = "The infrastructure bridges local and cloud resources securely."
p = tf.add_paragraph()
p.text = "On-Premises Data Center: Ubuntu Server running critical workloads."
p.level = 1
p = tf.add_paragraph()
p.text = "AWS Cloud (ap-south-1): VPC containing EC2, RDS, and S3."
p.level = 1
p = tf.add_paragraph()
p.text = "Secure Connectivity: AWS Site-to-Site VPN ensures encrypted traffic flow."
p.level = 1
p = tf.add_paragraph()
p.text = "Infrastructure as Code: Automated provisioning using Terraform."
p.level = 1

# Slide 3: Automated Cloud Bursting
slide = prs.slides.add_slide(prs.slide_layouts[1])
title = slide.shapes.title
body = slide.placeholders[1]
title.text = "Automated Cloud Bursting"
tf = body.text_frame
tf.text = "Dynamic scaling to handle unexpected resource demands."
p = tf.add_paragraph()
p.text = "Monitoring: Python daemon tracks local CPU and RAM utilization."
p.level = 1
p = tf.add_paragraph()
p.text = "Threshold Triggers: Launches burst EC2 instances in AWS when load exceeds 75% CPU or 80% RAM."
p.level = 1
p = tf.add_paragraph()
p.text = "Auto-Recovery: Terminates cloud instances once local load stabilizes."
p.level = 1
p = tf.add_paragraph()
p.text = "Notifications: Logs to CloudWatch and sends alerts via SNS."
p.level = 1

# Slide 4: Monitoring and Observability
slide = prs.slides.add_slide(prs.slide_layouts[1])
title = slide.shapes.title
body = slide.placeholders[1]
title.text = "Monitoring and Observability"
tf = body.text_frame
tf.text = "A complete stack for infrastructure visibility."
p = tf.add_paragraph()
p.text = "Prometheus: Scrapes metrics from local and cloud nodes."
p.level = 1
p = tf.add_paragraph()
p.text = "Grafana: Visualizes metrics (CPU, Memory, Disk, Network) on rich dashboards."
p.level = 1
p = tf.add_paragraph()
p.text = "Node Exporter: Gathers low-level system metrics."
p.level = 1
p = tf.add_paragraph()
p.text = "Alertmanager: Routes critical alerts based on predefined rules."
p.level = 1
p = tf.add_paragraph()
p.text = "Custom Probes: Ping-based VPN tunnel health monitoring."
p.level = 1

# Slide 5: Next.js Control Panel
slide = prs.slides.add_slide(prs.slide_layouts[1])
title = slide.shapes.title
body = slide.placeholders[1]
title.text = "Next.js Control Panel Dashboard"
tf = body.text_frame
tf.text = "A centralized UI for infrastructure management."
p = tf.add_paragraph()
p.text = "Tech Stack: Next.js 14, Tailwind CSS, shadcn/ui, AWS SDK v3."
p.level = 1
p = tf.add_paragraph()
p.text = "Features:"
p.level = 1
p = tf.add_paragraph()
p.text = "Live status of VPN tunnels and System Metrics."
p.level = 2
p = tf.add_paragraph()
p.text = "AWS Resource Inventory (EC2, RDS, S3)."
p.level = 2
p = tf.add_paragraph()
p.text = "Real-time CloudWatch log tailing via Server-Sent Events (SSE)."
p.level = 2
p = tf.add_paragraph()
p.text = "Manual Cloud Burst control."
p.level = 2

# Slide 6: Security and Best Practices
slide = prs.slides.add_slide(prs.slide_layouts[1])
title = slide.shapes.title
body = slide.placeholders[1]
title.text = "Security and Best Practices"
tf = body.text_frame
tf.text = "Built with security-first principles."
p = tf.add_paragraph()
p.text = "Network: IPsec encrypted tunnels, private subnets for databases."
p.level = 1
p = tf.add_paragraph()
p.text = "Application: Server Actions in Next.js ensure AWS credentials are never exposed to the client."
p.level = 1
p = tf.add_paragraph()
p.text = "Resilience: Exponential backoff and retry logic in AWS API calls."
p.level = 1

prs.save('/home/ankit/miniproject/Hybrid_Cloud_Architecture.pptx')
