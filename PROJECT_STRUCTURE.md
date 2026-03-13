# ProMailer Web — Project Structure

```
promailer-api/
├── src/
│   ├── config/
│   │   ├── db.js            # Supabase client setup
│   │   ├── redis.js         # Redis client setup
│   │   └── env.js           # Environment variable validation
│   │
│   ├── middleware/
│   │   ├── auth.js          # JWT verification middleware
│   │   ├── credits.js       # Credit check middleware
│   │   └── rateLimit.js     # Rate limiting per route
│   │
│   ├── routes/
│   │   ├── auth.js          # /auth/*
│   │   ├── accounts.js      # /accounts/*
│   │   ├── contacts.js      # /contacts/*
│   │   ├── templates.js     # /templates/*
│   │   ├── campaigns.js     # /campaigns/*
│   │   ├── inbox.js         # /inbox/*
│   │   ├── credits.js       # /credits/*
│   │   ├── stats.js         # /stats/*
│   │   ├── tracking.js      # /track/* (public)
│   │   └── settings.js      # /settings/*
│   │
│   ├── controllers/
│   │   ├── auth.controller.js
│   │   ├── accounts.controller.js
│   │   ├── contacts.controller.js
│   │   ├── templates.controller.js
│   │   ├── campaigns.controller.js
│   │   ├── inbox.controller.js
│   │   ├── credits.controller.js
│   │   ├── stats.controller.js
│   │   └── tracking.controller.js
│   │
│   ├── services/
│   │   ├── email.service.js     # SMTP/SendGrid/Mailgun/SES send logic
│   │   ├── tracking.service.js  # Open/click token generation & decode
│   │   ├── spam.service.js      # Spam score checker
│   │   └── imap.service.js      # Inbox fetch via IMAP
│   │
│   ├── workers/
│   │   ├── campaign.worker.js   # BullMQ — processes send jobs
│   │   └── inbox.worker.js      # BullMQ — fetches inbox periodically
│   │
│   └── utils/
│       ├── merge-tags.js        # {{first_name}} etc replacement
│       ├── validate-email.js    # Email format + MX check
│       └── logger.js            # Pino logger setup
│
├── .env                         # Environment variables
├── .env.example                 # Template for .env
├── package.json
├── server.js                    # Fastify app entry point
└── worker.js                    # BullMQ worker entry point (runs separately)
```

---

## Running the App

Two processes run in parallel:

```bash
# Terminal 1 — API server
node server.js

# Terminal 2 — Background workers (email sending)
node worker.js
```

On VPS, use PM2 to keep both running:
```bash
pm2 start server.js --name "promailer-api"
pm2 start worker.js --name "promailer-worker"
pm2 save
```
