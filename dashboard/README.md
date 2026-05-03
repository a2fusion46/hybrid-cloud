# Hybrid Cloud Control Panel

A Next.js 14 dashboard for monitoring and managing a hybrid cloud infrastructure spanning an on-premises Ubuntu 22.04 server and AWS resources connected via Site-to-Site VPN.

## Tech Stack

- **Framework**: Next.js 14 (App Router)
- **Styling**: Tailwind CSS + shadcn/ui components
- **AWS**: AWS SDK v3 for JavaScript (server-side only)
- **Security**: Server Actions — credentials never exposed to client

## Pages

| Route | Description |
|---|---|
| `/` | Dashboard — live CPU/RAM/disk metrics, VPN tunnel status, burst status |
| `/burst` | Burst Control — launch/terminate EC2 burst instances, select instance type |
| `/resources` | AWS Inventory — EC2, RDS, S3 with status badges and detail cards |
| `/logs` | CloudWatch Logs — real-time log tailing via SSE (Server-Sent Events) |
| `/settings` | Configuration — masked env vars, connectivity testing |

## Setup

### Prerequisites

- Node.js 18+ and npm
- AWS account with configured credentials
- Existing infrastructure (VPC, EC2, RDS, S3, VPN)

### Installation

```bash
cd dashboard

# Install dependencies
npm install

# Copy environment file and configure
cp .env.example .env.local
# Edit .env.local with your actual values

# Run development server
npm run dev
```

Open [http://localhost:3000](http://localhost:3000).

### Environment Variables

All AWS credentials are loaded server-side only (no `NEXT_PUBLIC_` prefix). See `.env.example` for the full list.

**Required variables:**
- `AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY`, `AWS_DEFAULT_REGION`
- `AWS_VPC_ID`, `AWS_PUBLIC_SUBNET_ID`, `AWS_SECURITY_GROUP_EC2`
- `EC2_INSTANCE_ID`, `EC2_KEY_PAIR_NAME`
- `DB_HOST`, `DB_PORT`, `DB_NAME`, `DB_USER`, `DB_PASSWORD`
- `S3_BUCKET_NAME`
- `VPN_TUNNEL1_IP`, `VPN_TUNNEL2_IP`

## Architecture

```
┌─────────────────────────────────┐
│  Next.js App (Server)           │
│  ┌───────────────────────────┐  │
│  │ Server Actions            │  │
│  │ (ec2, rds, s3, logs,     │  │
│  │  settings, burst)        │  │
│  └─────────┬─────────────────┘  │
│            │ AWS SDK v3          │
│            ▼                     │
│  ┌───────────────────────────┐  │
│  │ AWS Clients (server-only) │  │
│  │ EC2, RDS, S3, CW Logs,   │  │
│  │ SNS                      │  │
│  └───────────────────────────┘  │
└──────────┬──────────────────────┘
           │
           ▼
    ┌──────────────┐
    │  AWS Cloud   │
    │  ap-south-1  │
    └──────────────┘
```

## Production Deployment

```bash
npm run build
npm start
```

For Docker:
```bash
docker build -t hybrid-cloud-dashboard .
docker run -p 3000:3000 --env-file .env.local hybrid-cloud-dashboard
```

## File Structure

```
dashboard/
├── src/
│   ├── app/
│   │   ├── layout.tsx              # Root layout + sidebar
│   │   ├── page.tsx                # Dashboard
│   │   ├── globals.css             # Design system
│   │   ├── burst/page.tsx          # Burst control
│   │   ├── resources/page.tsx      # AWS inventory
│   │   ├── logs/page.tsx           # Log tailing
│   │   ├── settings/page.tsx       # Config + connectivity
│   │   └── api/logs/stream/route.ts # SSE endpoint
│   ├── actions/                    # Server Actions
│   │   ├── ec2-actions.ts
│   │   ├── resource-actions.ts
│   │   ├── log-actions.ts
│   │   └── settings-actions.ts
│   ├── components/
│   │   ├── ui/                     # shadcn/ui primitives
│   │   └── layout/sidebar.tsx
│   └── lib/
│       ├── aws/clients.ts          # SDK client factory
│       ├── types.ts                # TypeScript interfaces
│       └── utils.ts                # Utilities
├── package.json
├── tailwind.config.ts
├── tsconfig.json
├── next.config.mjs
├── .env.example
└── README.md
```
