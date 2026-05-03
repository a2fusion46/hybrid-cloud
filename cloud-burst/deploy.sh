#!/bin/bash
set -e

# Configuration
REGION="ap-south-1" # Replace if your region is different

echo "🚀 Starting Deployment Process for Cloud-Burst Agent..."

# Step 1: Get ECR Repository URL from Terraform
echo "📦 Retrieving ECR Repository URL from Terraform..."
cd .. # Go to terraform directory
REPO_URL=$(terraform output -raw ecr_repository_url 2>/dev/null || echo "")

if [ -z "$REPO_URL" ]; then
    echo "❌ Error: Could not retrieve ecr_repository_url."
    echo "Make sure you have run 'terraform apply' first to create the ECR repository."
    exit 1
fi
echo "✅ ECR Repository: $REPO_URL"

# Step 2: Extract AWS Account ID
AWS_ACCOUNT_ID=$(echo $REPO_URL | cut -d'.' -f1)

# Step 3: Login to AWS ECR
echo "🔐 Logging into AWS ECR..."
aws ecr get-login-password --region $REGION | docker login --username AWS --password-stdin $REPO_URL

# Step 4: Build the Docker Image
echo "🛠️ Building Docker image..."
cd cloud-burst # Go back to agent directory
docker build -t cloud-burst-agent .

# Step 5: Tag the Docker Image
echo "🏷️ Tagging image..."
docker tag cloud-burst-agent:latest $REPO_URL:latest

# Step 6: Push to ECR
echo "⬆️ Pushing image to ECR..."
docker push $REPO_URL:latest

echo "🎉 Deployment to ECR Complete!"
echo "Your image is now ready to be used by ECS Fargate or any other service."
