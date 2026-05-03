#!/bin/bash
# ═══════════════════════════════════════════════════════════════
# aws_harden_commands.sh — AWS CLI commands to harden the cloud side
#
# Prerequisites:
#   - AWS CLI v2 installed and configured
#   - Sufficient IAM permissions (admin or security role)
#
# Usage: Review each section, then run:
#   chmod +x aws_harden_commands.sh && ./aws_harden_commands.sh
# ═══════════════════════════════════════════════════════════════

set -euo pipefail

REGION="ap-south-1"
ACCOUNT_ID=$(aws sts get-caller-identity --query Account --output text)
BUCKET="hybrid-cloud-bucket-yourname"
VPC_ID="vpc-0abc1234567890def"
TRAIL_BUCKET="hybrid-cloud-cloudtrail-${ACCOUNT_ID}"
IAM_USER="hybrid-cloud-user"
POLICY_FILE="$(dirname "$0")/iam_least_privilege.json"

echo "Account: ${ACCOUNT_ID} | Region: ${REGION}"
echo ""

# ═══════════════════════════════════════════════════════════════
# 1. CLOUDTRAIL — Enable multi-region logging
# ═══════════════════════════════════════════════════════════════
echo "─── 1. CloudTrail (all regions) ───"

# Create dedicated trail bucket
aws s3api create-bucket \
    --bucket "${TRAIL_BUCKET}" \
    --region "${REGION}" \
    --create-bucket-configuration LocationConstraint="${REGION}" \
    2>/dev/null || echo "Trail bucket already exists"

# Apply bucket policy for CloudTrail
aws s3api put-bucket-policy \
    --bucket "${TRAIL_BUCKET}" \
    --policy "{
        \"Version\": \"2012-10-17\",
        \"Statement\": [
            {
                \"Sid\": \"CloudTrailAclCheck\",
                \"Effect\": \"Allow\",
                \"Principal\": {\"Service\": \"cloudtrail.amazonaws.com\"},
                \"Action\": \"s3:GetBucketAcl\",
                \"Resource\": \"arn:aws:s3:::${TRAIL_BUCKET}\"
            },
            {
                \"Sid\": \"CloudTrailWrite\",
                \"Effect\": \"Allow\",
                \"Principal\": {\"Service\": \"cloudtrail.amazonaws.com\"},
                \"Action\": \"s3:PutObject\",
                \"Resource\": \"arn:aws:s3:::${TRAIL_BUCKET}/AWSLogs/${ACCOUNT_ID}/*\",
                \"Condition\": {\"StringEquals\": {\"s3:x-amz-acl\": \"bucket-owner-full-control\"}}
            }
        ]
    }"

# Block public access on trail bucket
aws s3api put-public-access-block \
    --bucket "${TRAIL_BUCKET}" \
    --public-access-block-configuration \
    BlockPublicAcls=true,IgnorePublicAcls=true,BlockPublicPolicy=true,RestrictPublicBuckets=true

# Enable SSE on trail bucket
aws s3api put-bucket-encryption \
    --bucket "${TRAIL_BUCKET}" \
    --server-side-encryption-configuration \
    '{"Rules":[{"ApplyServerSideEncryptionByDefault":{"SSEAlgorithm":"aws:kms"},"BucketKeyEnabled":true}]}'

# Create multi-region trail with log file validation
aws cloudtrail create-trail \
    --name "hybrid-cloud-trail" \
    --s3-bucket-name "${TRAIL_BUCKET}" \
    --is-multi-region-trail \
    --enable-log-file-validation \
    --include-global-service-events \
    --tags-list Key=Project,Value=hybrid-cloud Key=ManagedBy,Value=aws-harden-script \
    2>/dev/null || echo "Trail already exists"

# Start logging
aws cloudtrail start-logging \
    --name "hybrid-cloud-trail"

echo "✓ CloudTrail enabled: multi-region, log validation, encrypted"

# ═══════════════════════════════════════════════════════════════
# 2. S3 BUCKET LOGGING — Access logs for backup bucket
# ═══════════════════════════════════════════════════════════════
echo ""; echo "─── 2. S3 Bucket Logging ───"

# Create logging bucket
LOGGING_BUCKET="${BUCKET}-access-logs"
aws s3api create-bucket \
    --bucket "${LOGGING_BUCKET}" \
    --region "${REGION}" \
    --create-bucket-configuration LocationConstraint="${REGION}" \
    2>/dev/null || echo "Logging bucket already exists"

# Block public access on logging bucket
aws s3api put-public-access-block \
    --bucket "${LOGGING_BUCKET}" \
    --public-access-block-configuration \
    BlockPublicAcls=true,IgnorePublicAcls=true,BlockPublicPolicy=true,RestrictPublicBuckets=true

# Enable access logging on main bucket
aws s3api put-bucket-logging \
    --bucket "${BUCKET}" \
    --bucket-logging-status "{
        \"LoggingEnabled\": {
            \"TargetBucket\": \"${LOGGING_BUCKET}\",
            \"TargetPrefix\": \"access-logs/\"
        }
    }"

echo "✓ S3 access logging enabled → ${LOGGING_BUCKET}"

# ═══════════════════════════════════════════════════════════════
# 3. VPC FLOW LOGS — Already in Terraform, verify here
# ═══════════════════════════════════════════════════════════════
echo ""; echo "─── 3. VPC Flow Logs ───"

EXISTING_FLOWS=$(aws ec2 describe-flow-logs \
    --filter "Name=resource-id,Values=${VPC_ID}" \
    --query 'FlowLogs[].FlowLogId' --output text)

if [[ -n "$EXISTING_FLOWS" ]]; then
    echo "✓ VPC Flow Logs already enabled: ${EXISTING_FLOWS}"
else
    # Create CloudWatch log group
    aws logs create-log-group \
        --log-group-name "/hybrid/vpc-flow-logs" \
        --region "${REGION}" 2>/dev/null || true

    aws logs put-retention-policy \
        --log-group-name "/hybrid/vpc-flow-logs" \
        --retention-in-days 90

    # Create IAM role for flow logs (if not from Terraform)
    echo "WARNING: VPC Flow Logs not found — create via Terraform (network.tf) or manually"
fi

# ═══════════════════════════════════════════════════════════════
# 4. IAM — Apply least-privilege policy
# ═══════════════════════════════════════════════════════════════
echo ""; echo "─── 4. IAM Least-Privilege Policy ───"

POLICY_NAME="HybridCloudLeastPrivilege"

# Create or update the policy
EXISTING_POLICY_ARN=$(aws iam list-policies \
    --scope Local \
    --query "Policies[?PolicyName=='${POLICY_NAME}'].Arn" \
    --output text 2>/dev/null)

if [[ -n "$EXISTING_POLICY_ARN" && "$EXISTING_POLICY_ARN" != "None" ]]; then
    # Create new version (keeps existing)
    aws iam create-policy-version \
        --policy-arn "${EXISTING_POLICY_ARN}" \
        --policy-document "file://${POLICY_FILE}" \
        --set-as-default
    echo "✓ IAM policy updated: ${EXISTING_POLICY_ARN}"
else
    POLICY_ARN=$(aws iam create-policy \
        --policy-name "${POLICY_NAME}" \
        --policy-document "file://${POLICY_FILE}" \
        --description "Least-privilege policy for hybrid cloud on-prem user" \
        --tags Key=Project,Value=hybrid-cloud \
        --query 'Policy.Arn' --output text)
    echo "✓ IAM policy created: ${POLICY_ARN}"

    # Attach to user
    aws iam attach-user-policy \
        --user-name "${IAM_USER}" \
        --policy-arn "${POLICY_ARN}"
    echo "✓ Policy attached to user: ${IAM_USER}"
fi

# Remove any overly permissive inline policies
INLINE_POLICIES=$(aws iam list-user-policies \
    --user-name "${IAM_USER}" \
    --query 'PolicyNames[]' --output text 2>/dev/null)

for pol in $INLINE_POLICIES; do
    echo "WARNING: Found inline policy '${pol}' — review and consider removing:"
    echo "  aws iam delete-user-policy --user-name ${IAM_USER} --policy-name ${pol}"
done

# Check for admin-level managed policies
ATTACHED=$(aws iam list-attached-user-policies \
    --user-name "${IAM_USER}" \
    --query "AttachedPolicies[?PolicyArn=='arn:aws:iam::aws:policy/AdministratorAccess'].PolicyName" \
    --output text 2>/dev/null)

if [[ -n "$ATTACHED" ]]; then
    echo "⚠ CRITICAL: AdministratorAccess is attached! Remove it:"
    echo "  aws iam detach-user-policy --user-name ${IAM_USER} --policy-arn arn:aws:iam::aws:policy/AdministratorAccess"
fi

# Enforce MFA on the user
echo "Recommendation: Enable MFA for ${IAM_USER}:"
echo "  aws iam enable-mfa-device --user-name ${IAM_USER} --serial-number <mfa-arn> --authentication-code1 <code1> --authentication-code2 <code2>"

# ═══════════════════════════════════════════════════════════════
# 5. GUARDDUTY — Enable threat detection
# ═══════════════════════════════════════════════════════════════
echo ""; echo "─── 5. GuardDuty ───"

GD_DETECTOR=$(aws guardduty list-detectors \
    --region "${REGION}" \
    --query 'DetectorIds[0]' --output text 2>/dev/null)

if [[ -n "$GD_DETECTOR" && "$GD_DETECTOR" != "None" ]]; then
    echo "✓ GuardDuty already enabled: ${GD_DETECTOR}"
    # Ensure all features are on
    aws guardduty update-detector \
        --detector-id "${GD_DETECTOR}" \
        --enable \
        --finding-publishing-frequency FIFTEEN_MINUTES \
        --region "${REGION}"
else
    GD_DETECTOR=$(aws guardduty create-detector \
        --enable \
        --finding-publishing-frequency FIFTEEN_MINUTES \
        --tags Project=hybrid-cloud,ManagedBy=aws-harden-script \
        --region "${REGION}" \
        --query 'DetectorId' --output text)
    echo "✓ GuardDuty enabled: ${GD_DETECTOR}"
fi

# ═══════════════════════════════════════════════════════════════
# 6. SECURITY HUB — Enable with CIS and AWS best practices
# ═══════════════════════════════════════════════════════════════
echo ""; echo "─── 6. Security Hub ───"

aws securityhub enable-security-hub \
    --enable-default-standards \
    --tags Project=hybrid-cloud \
    --region "${REGION}" \
    2>/dev/null && echo "✓ Security Hub enabled with default standards" \
    || echo "✓ Security Hub already enabled"

# Enable CIS AWS Foundations
aws securityhub batch-enable-standards \
    --standards-subscription-requests \
    "[{\"StandardsArn\":\"arn:aws:securityhub:::ruleset/cis-aws-foundations-benchmark/v/1.4.0\"}]" \
    --region "${REGION}" \
    2>/dev/null || echo "  CIS standard already enabled"

# Enable AWS Foundational Security Best Practices
aws securityhub batch-enable-standards \
    --standards-subscription-requests \
    "[{\"StandardsArn\":\"arn:aws:securityhub:${REGION}::standards/aws-foundational-security-best-practices/v/1.0.0\"}]" \
    --region "${REGION}" \
    2>/dev/null || echo "  AWS Best Practices standard already enabled"

# ═══════════════════════════════════════════════════════════════
# 7. S3 — Block all public access + MFA Delete
# ═══════════════════════════════════════════════════════════════
echo ""; echo "─── 7. S3 Public Access Block + MFA Delete ───"

# Block all public access (account-level)
aws s3control put-public-access-block \
    --account-id "${ACCOUNT_ID}" \
    --public-access-block-configuration \
    BlockPublicAcls=true,IgnorePublicAcls=true,BlockPublicPolicy=true,RestrictPublicBuckets=true \
    --region "${REGION}"

echo "✓ Account-level S3 public access blocked"

# Block public access on backup bucket (belt and suspenders)
aws s3api put-public-access-block \
    --bucket "${BUCKET}" \
    --public-access-block-configuration \
    BlockPublicAcls=true,IgnorePublicAcls=true,BlockPublicPolicy=true,RestrictPublicBuckets=true

echo "✓ Bucket-level public access blocked: ${BUCKET}"

# MFA Delete on versioned bucket
# NOTE: This MUST be run with root account credentials
echo ""
echo "⚠ MFA Delete requires ROOT account credentials. Run manually:"
echo "  aws s3api put-bucket-versioning \\"
echo "    --bucket ${BUCKET} \\"
echo "    --versioning-configuration Status=Enabled,MFADelete=Enabled \\"
echo "    --mfa 'arn:aws:iam::${ACCOUNT_ID}:mfa/root-account-mfa-device <mfa-code>'"

# ═══════════════════════════════════════════════════════════════
# 8. ADDITIONAL HARDENING
# ═══════════════════════════════════════════════════════════════
echo ""; echo "─── 8. Additional Hardening ───"

# Enable EBS default encryption
aws ec2 enable-ebs-encryption-by-default \
    --region "${REGION}" \
    2>/dev/null && echo "✓ EBS default encryption enabled" || echo "✓ EBS encryption already enabled"

# Enable IMDSv2 requirement on existing EC2 instances
INSTANCES=$(aws ec2 describe-instances \
    --region "${REGION}" \
    --filters "Name=tag:Project,Values=hybrid-cloud" \
    --query 'Reservations[].Instances[].InstanceId' --output text)

for inst in $INSTANCES; do
    aws ec2 modify-instance-metadata-options \
        --instance-id "$inst" \
        --http-tokens required \
        --http-endpoint enabled \
        --region "${REGION}" 2>/dev/null
    echo "✓ IMDSv2 enforced on: ${inst}"
done

# Enable IAM Access Analyzer
aws accessanalyzer create-analyzer \
    --analyzer-name "hybrid-cloud-analyzer" \
    --type ACCOUNT \
    --tags Project=hybrid-cloud \
    --region "${REGION}" \
    2>/dev/null && echo "✓ IAM Access Analyzer enabled" || echo "✓ Access Analyzer already exists"

# Set IAM password policy
aws iam update-account-password-policy \
    --minimum-password-length 14 \
    --require-symbols \
    --require-numbers \
    --require-uppercase-characters \
    --require-lowercase-characters \
    --max-password-age 90 \
    --password-reuse-prevention 24 \
    --allow-users-to-change-password \
    2>/dev/null && echo "✓ IAM password policy hardened" || echo "  Password policy update skipped"

echo ""
echo "═══════════════════════════════════════════════════════════"
echo "  AWS Hardening Complete"
echo "═══════════════════════════════════════════════════════════"
echo ""
echo "Remaining manual steps:"
echo "  1. Enable MFA Delete on S3 (requires root — see command above)"
echo "  2. Enable MFA on IAM user: ${IAM_USER}"
echo "  3. Remove AdministratorAccess if attached"
echo "  4. Subscribe to SNS topic for GuardDuty findings"
echo "  5. Review Security Hub findings after 24h"
