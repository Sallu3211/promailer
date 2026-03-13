# ProMailer Web — Backend API

Email campaign platform backend. Built with **Fastify + Node.js**, **Supabase**, **Redis**, and **BullMQ**.

## Stack

| Layer | Technology |
|---|---|
| API Framework | Fastify (Node.js) |
| Database + Auth | Supabase (Postgres) |
| Queue + Workers | BullMQ + Redis |
| Email Send | Nodemailer (SMTP/Gmail/SES), SendGrid, Mailgun |
| Inbox Fetch | IMAP via `imap` + `mailparser` |

---

## Project Structure

```
promailer-api/
├── server.js                 # API server entry point
├── worker.js                 # Background worker entry point
├── ecosystem.config.cjs      # PM2 config (runs both)
├── deploy.sh                 # One-command VPS deploy script
├── supabase_schema.sql       # Run once in Supabase SQL editor
├── .env.example              # Copy to .env and fill in values
└── src/
    ├── config/
    │   ├── db.js             # Supabase client
    │   └── redis.js          # Redis client
    ├── middleware/
    │   ├── auth.js           # JWT auth middleware
    │   └── credits.js        # Credit check + deduct + refund
    ├── routes/
    │   ├── auth.js           # /v1/auth/*
    │   ├── accounts.js       # /v1/accounts/*
    │   ├── contacts.js       # /v1/contacts/*
    │   ├── templates.js      # /v1/templates/*
    │   ├── campaigns.js      # /v1/campaigns/*
    │   ├── inbox.js          # /v1/inbox/*
    │   ├── credits.js        # /v1/credits/*
    │   ├── stats.js          # /v1/stats/*
    │   ├── settings.js       # /v1/settings/*
    │   └── tracking.js       # /v1/track/* (public - open pixel + click)
    ├── services/
    │   ├── email.service.js  # Send via SMTP/SendGrid/Mailgun
    │   ├── imap.service.js   # Fetch inbox via IMAP
    │   └── tracking.service.js # Open/click token management
    ├── workers/
    │   ├── campaign.worker.js # BullMQ - sends campaign emails
    │   └── inbox.worker.js    # BullMQ - fetches inboxes
    └── utils/
        ├── merge-tags.js     # {{first_name}} replacement
        └── validate-email.js # Email format validation
```

---

## Quick Start (Local / Windows)

### 1. Install dependencies
```bash
npm install
```

### 2. Set up environment
```bash
cp .env.example .env
# Edit .env with your Supabase URL and service key
```

### 3. Set up database
- Go to supabase.com → SQL Editor
- Paste and run `supabase_schema.sql`

### 4. Start Redis
- **WSL:** `sudo service redis-server start`
- **Memurai:** starts automatically as Windows service

### 5. Run the app (two terminals)
```bash
# Terminal 1 — API server
node server.js

# Terminal 2 — Background worker
node worker.js
```

### 6. Test
```bash
curl http://localhost:3000/health
# {"status":"ok","time":"..."}
```

---

## Production (VPS)

```bash
# Start with PM2
pm2 start ecosystem.config.cjs --env production
pm2 save

# Deploy updates
bash deploy.sh
```

---

## API Base URL

```
http://localhost:3000/v1        # local
https://api.yourdomain.com/v1   # production
```

Full API documentation: see `API_DOCUMENTATION.md`

---

## Environment Variables

| Variable | Description |
|---|---|
| `PORT` | Server port (default 3000) |
| `NODE_ENV` | `development` or `production` |
| `FRONTEND_URL` | Your React app URL (for CORS) |
| `SUPABASE_URL` | From Supabase project settings |
| `SUPABASE_SERVICE_KEY` | Service role key (backend only) |
| `REDIS_URL` | Redis connection string |
| `TRACKING_DOMAIN` | Base URL for open/click tracking |
| `ENCRYPTION_KEY` | 32-char secret for encrypting passwords |

---

## Supported Email Providers

- Gmail (App Password)
- Custom SMTP
- Amazon SES
- SendGrid (API key)
- Mailgun (API key + domain)

---

## Credit System

- New users get **500 free credits** on signup (via Supabase trigger)
- Each email sent costs **1 credit**
- Credits are deducted atomically before campaign starts
- Unused credits are **refunded** if campaign is cancelled
- Full history tracked in `credit_history` table
