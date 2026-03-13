# ProMailer Web — API Documentation
**Stack:** Fastify + Node.js · Supabase (Postgres) · Redis · BullMQ  
**Base URL:** `https://api.yourdomain.com/v1`  
**Auth:** Bearer JWT token (issued by Supabase Auth)

---

## Authentication Header
Every protected route requires:
```
Authorization: Bearer <jwt_token>
```

---

## 1. AUTH ROUTES `/auth`

### POST `/auth/register`
Register a new user. Gives 500 free credits on signup.

**Body:**
```json
{
  "email": "user@example.com",
  "password": "secret123",
  "name": "John Doe"
}
```
**Response `201`:**
```json
{
  "user": { "id": "uuid", "email": "user@example.com", "name": "John Doe" },
  "token": "eyJ...",
  "credits": 500
}
```

---

### POST `/auth/login`
**Body:**
```json
{ "email": "user@example.com", "password": "secret123" }
```
**Response `200`:**
```json
{
  "token": "eyJ...",
  "user": { "id": "uuid", "email": "...", "name": "..." },
  "credits": 342
}
```

---

### POST `/auth/logout`
Protected. Invalidates session.  
**Response `200`:** `{ "message": "Logged out" }`

---

### GET `/auth/me`
Protected. Returns current user info + credits.  
**Response `200`:**
```json
{
  "id": "uuid",
  "email": "user@example.com",
  "name": "John Doe",
  "credits": 342,
  "plan": "free",
  "created_at": "2025-01-01T00:00:00Z"
}
```

---

## 2. ACCOUNTS ROUTES `/accounts`
> Email sending accounts (Gmail, SendGrid, Mailgun, SES, SMTP)

### GET `/accounts`
Protected. List all sending accounts for current user.  
**Response `200`:**
```json
{
  "accounts": [
    {
      "id": 1,
      "name": "My Gmail",
      "provider": "gmail",
      "email": "me@gmail.com",
      "daily_limit": 500,
      "sent_today": 123,
      "remaining_today": 377,
      "active": true
    }
  ]
}
```

---

### POST `/accounts`
Protected. Add a new sending account.

**Body:**
```json
{
  "name": "My Gmail",
  "provider": "gmail",
  "email": "me@gmail.com",
  "password": "app-password",
  "smtp_host": "",
  "smtp_port": 587,
  "daily_limit": 500,
  "from_name": "John Doe",
  "use_tls": true
}
```
**Response `201`:**
```json
{ "id": 1, "name": "My Gmail", "provider": "gmail", "active": true }
```

---

### PUT `/accounts/:id`
Protected. Update account settings.  
**Body:** Same fields as POST (all optional)  
**Response `200`:** Updated account object

---

### DELETE `/accounts/:id`
Protected.  
**Response `200`:** `{ "message": "Account deleted" }`

---

### POST `/accounts/:id/test`
Protected. Test SMTP connection.  
**Response `200`:**
```json
{ "success": true, "message": "Connection successful", "latency_ms": 312 }
```

---

### POST `/accounts/:id/send-test`
Protected. Send a test email.  
**Body:** `{ "to": "test@example.com" }`  
**Response `200`:** `{ "success": true, "message": "Test email sent" }`

---

### GET `/accounts/:id/stats`
Protected. Daily send stats for this account.  
**Response `200`:**
```json
{
  "sent_today": 123,
  "daily_limit": 500,
  "remaining": 377,
  "reset_at": "2025-01-02T00:00:00Z"
}
```

---

## 3. CONTACTS ROUTES `/contacts`

### GET `/contacts/lists`
Protected. Get all contact lists.  
**Response `200`:**
```json
{
  "lists": [
    { "id": 1, "name": "Newsletter", "contact_count": 1200, "created_at": "..." }
  ]
}
```

---

### POST `/contacts/lists`
Protected.  
**Body:** `{ "name": "My List" }`  
**Response `201`:** `{ "id": 1, "name": "My List", "contact_count": 0 }`

---

### PUT `/contacts/lists/:id`
Protected.  
**Body:** `{ "name": "New Name" }`  
**Response `200`:** Updated list object

---

### DELETE `/contacts/lists/:id`
Protected. Deletes list and all its contacts.  
**Response `200`:** `{ "message": "List deleted" }`

---

### GET `/contacts/lists/:id/contacts`
Protected. Get contacts in a list with filters.

**Query params:**
| Param | Type | Description |
|-------|------|-------------|
| `page` | int | Page number (default 1) |
| `limit` | int | Per page (default 50, max 500) |
| `search` | string | Search by email/name |
| `tag` | string | Filter by tag |
| `status` | string | `active`, `unsubscribed`, `bounced` |

**Response `200`:**
```json
{
  "contacts": [
    {
      "id": 1,
      "email": "user@example.com",
      "first_name": "Jane",
      "last_name": "Doe",
      "company": "Acme",
      "phone": "+1234567890",
      "tags": "vip,newsletter",
      "unsubscribed": false,
      "bounced": false,
      "custom1": "",
      "custom2": "",
      "created_at": "..."
    }
  ],
  "total": 1200,
  "page": 1,
  "pages": 24
}
```

---

### POST `/contacts/lists/:id/contacts`
Protected. Add single contact.  
**Body:**
```json
{
  "email": "user@example.com",
  "first_name": "Jane",
  "last_name": "Doe",
  "company": "Acme",
  "phone": "",
  "tags": "vip,lead",
  "custom1": "",
  "custom2": ""
}
```
**Response `201`:** Contact object

---

### POST `/contacts/lists/:id/import`
Protected. Bulk import from CSV.  
**Content-Type:** `multipart/form-data`  
**Body:** `file` (CSV file)  

**CSV expected columns:**
```
email, first_name, last_name, company, phone, tags, custom1, custom2
```

**Response `200`:**
```json
{
  "imported": 950,
  "skipped": 42,
  "duplicates": 8,
  "errors": 2
}
```

---

### PUT `/contacts/:id`
Protected. Update a contact.  
**Body:** Any contact fields  
**Response `200`:** Updated contact object

---

### DELETE `/contacts/:id`
Protected.  
**Response `200`:** `{ "message": "Contact deleted" }`

---

### POST `/contacts/:id/unsubscribe`
Protected.  
**Body:** `{ "value": true }`  
**Response `200`:** `{ "unsubscribed": true }`

---

### GET `/contacts/lists/:id/tags`
Protected. Get all unique tags in a list.  
**Response `200`:** `{ "tags": ["vip", "newsletter", "lead"] }`

---

## 4. TEMPLATES ROUTES `/templates`

### GET `/templates`
Protected. List all email templates.  
**Response `200`:**
```json
{
  "templates": [
    { "id": 1, "name": "Welcome Email", "subject": "Welcome to {{company}}!", "created_at": "..." }
  ]
}
```

---

### POST `/templates`
Protected. Create a template.  
**Body:**
```json
{
  "name": "Welcome Email",
  "subject": "Welcome to {{company}}!",
  "html": "<h1>Hi {{first_name}}</h1><p>Welcome!</p>"
}
```
**Response `201`:** Template object with `id`

---

### GET `/templates/:id`
Protected. Get full template including HTML.  
**Response `200`:** Full template object

---

### PUT `/templates/:id`
Protected. Update template.  
**Body:** Any template fields  
**Response `200`:** Updated template object

---

### DELETE `/templates/:id`
Protected.  
**Response `200`:** `{ "message": "Template deleted" }`

---

### POST `/templates/:id/spam-check`
Protected. Check spam score of template.  
**Response `200`:**
```json
{
  "score": 1.2,
  "max_score": 10,
  "status": "good",
  "flags": [
    { "rule": "MISSING_UNSUBSCRIBE", "description": "No unsubscribe link found", "score": 1.2 }
  ]
}
```

---

## 5. CAMPAIGNS ROUTES `/campaigns`

### GET `/campaigns`
Protected. List all campaigns.  
**Response `200`:**
```json
{
  "campaigns": [
    {
      "id": 1,
      "name": "Jan Newsletter",
      "status": "completed",
      "total": 1000,
      "sent": 998,
      "failed": 2,
      "opened": 312,
      "clicked": 87,
      "bounced": 5,
      "unsubscribed": 3,
      "replied": 14,
      "created_at": "...",
      "started_at": "...",
      "finished_at": "..."
    }
  ]
}
```

---

### POST `/campaigns`
Protected. Create a new campaign.  

**Body:**
```json
{
  "name": "Jan Newsletter",
  "subject": "Our January update 🎉",
  "from_name": "John from Acme",
  "reply_to": "john@acme.com",
  "list_id": 1,
  "template_id": 2,
  "account_ids": [1, 2, 3],
  "track_opens": true,
  "track_clicks": true,
  "send_delay_min": 30,
  "send_delay_max": 120,
  "followup_enabled": false,
  "followup_subject": "",
  "followup_html": "",
  "followup_days": 3
}
```
**Response `201`:** Campaign object with `id` and `status: "draft"`

---

### GET `/campaigns/:id`
Protected. Get full campaign details.  
**Response `200`:** Full campaign object + per-recipient stats

---

### PUT `/campaigns/:id`
Protected. Update campaign (only if status is `draft`).  
**Response `200`:** Updated campaign object

---

### DELETE `/campaigns/:id`
Protected. Delete campaign.  
**Response `200`:** `{ "message": "Campaign deleted" }`

---

### POST `/campaigns/:id/start`
Protected. Start sending the campaign. Deducts credits.

**Credit check:** Requires `credits >= total_contacts`

**Response `202`:**
```json
{
  "message": "Campaign queued",
  "job_id": "bull-job-123",
  "estimated_minutes": 45,
  "credits_deducted": 1000,
  "credits_remaining": 342
}
```

**Response `402` (not enough credits):**
```json
{
  "error": "Insufficient credits",
  "required": 1000,
  "available": 342
}
```

---

### POST `/campaigns/:id/pause`
Protected. Pause a running campaign.  
**Response `200`:** `{ "status": "paused" }`

---

### POST `/campaigns/:id/resume`
Protected. Resume a paused campaign.  
**Response `200`:** `{ "status": "running" }`

---

### POST `/campaigns/:id/cancel`
Protected. Cancel campaign. Refunds unused credits.  
**Response `200`:** `{ "status": "cancelled", "credits_refunded": 234 }`

---

### GET `/campaigns/:id/recipients`
Protected. Get all recipients with their statuses.  

**Query params:** `page`, `limit`, `status` (`sent`, `failed`, `opened`, `clicked`, `bounced`, `unsubscribed`)

**Response `200`:**
```json
{
  "recipients": [
    {
      "email": "user@example.com",
      "first_name": "Jane",
      "status": "opened",
      "sent_at": "...",
      "opened_at": "...",
      "clicked_at": null
    }
  ],
  "total": 1000,
  "page": 1
}
```

---

### GET `/campaigns/:id/analytics`
Protected. Full analytics for a campaign.  
**Response `200`:**
```json
{
  "summary": {
    "total": 1000, "sent": 998, "failed": 2,
    "open_rate": 31.2, "click_rate": 8.7,
    "bounce_rate": 0.5, "unsub_rate": 0.3
  },
  "timeline": [
    { "hour": "2025-01-01T10:00:00Z", "sent": 120, "opened": 45 }
  ],
  "top_links": [
    { "url": "https://acme.com/offer", "clicks": 54 }
  ]
}
```

---

## 6. INBOX ROUTES `/inbox`

### GET `/inbox`
Protected. Get all inbox messages.

**Query params:**
| Param | Type | Description |
|-------|------|-------------|
| `account` | string | Filter by account email |
| `replies_only` | bool | Show only replies to campaigns |
| `limit` | int | Max messages (default 200) |

**Response `200`:**
```json
{
  "messages": [
    {
      "id": 1,
      "account_email": "me@gmail.com",
      "from_email": "customer@example.com",
      "from_name": "Jane Doe",
      "subject": "Re: Your offer",
      "body_text": "Hi, I'm interested...",
      "is_reply": true,
      "campaign_id": 3,
      "received_at": "...",
      "read": false
    }
  ],
  "total": 42,
  "unread": 7
}
```

---

### POST `/inbox/fetch`
Protected. Trigger a manual inbox fetch for all accounts.  
**Response `202`:** `{ "message": "Inbox fetch queued" }`

---

### PUT `/inbox/:id/read`
Protected. Mark message as read.  
**Response `200`:** `{ "read": true }`

---

## 7. CREDITS ROUTES `/credits`

### GET `/credits`
Protected. Get current credit balance + history.  
**Response `200`:**
```json
{
  "balance": 342,
  "used_total": 1158,
  "history": [
    { "amount": -1000, "reason": "Campaign: Jan Newsletter", "date": "..." },
    { "amount": +500,  "reason": "Signup bonus", "date": "..." }
  ]
}
```

---

## 8. STATS ROUTES `/stats`

### GET `/stats/dashboard`
Protected. Main dashboard KPIs.  
**Response `200`:**
```json
{
  "total_sent": 15420,
  "total_campaigns": 12,
  "avg_open_rate": 28.4,
  "avg_click_rate": 6.2,
  "active_accounts": 3,
  "total_contacts": 4820,
  "credits_remaining": 342,
  "recent_campaigns": [ ... ]
}
```

---

### GET `/stats/accounts`
Protected. Per-account send stats.  
**Response `200`:** Array of account stats with daily send counts

---

## 9. TRACKING ROUTES `/track`
> Public routes — no auth (called by email clients)

### GET `/track/open/:token`
Records email open. Returns a 1x1 transparent pixel.  
**Response:** `image/gif` (1x1 pixel)

---

### GET `/track/click/:token`
Records link click. Redirects to original URL.  
**Response:** `302 Redirect` to destination URL

---

### POST `/track/unsubscribe/:token`
Records unsubscribe from email link.  
**Response `200`:** HTML unsubscribe confirmation page

---

## 10. SETTINGS ROUTES `/settings`

### GET `/settings`
Protected. Get all user settings.  
**Response `200`:**
```json
{
  "tracking_domain": "track.yourdomain.com",
  "default_from_name": "John Doe",
  "default_reply_to": "john@acme.com",
  "unsubscribe_text": "Click here to unsubscribe",
  "timezone": "UTC"
}
```

---

### PUT `/settings`
Protected. Update settings.  
**Body:** Any settings fields  
**Response `200`:** Updated settings object

---

## Error Format
All errors follow this format:
```json
{
  "error": "Human readable message",
  "code": "ERROR_CODE",
  "statusCode": 400
}
```

**Common error codes:**
| Code | Status | Meaning |
|------|--------|---------|
| `UNAUTHORIZED` | 401 | Missing or invalid token |
| `FORBIDDEN` | 403 | Resource belongs to another user |
| `NOT_FOUND` | 404 | Resource doesn't exist |
| `INSUFFICIENT_CREDITS` | 402 | Not enough credits to send |
| `VALIDATION_ERROR` | 400 | Invalid request body |
| `RATE_LIMITED` | 429 | Too many requests |
| `ACCOUNT_LIMIT_REACHED` | 400 | Daily send limit reached |

---

## Rate Limiting
| Route group | Limit |
|-------------|-------|
| `/auth/login` | 10 requests / 15 min per IP |
| `/auth/register` | 5 requests / hour per IP |
| All other routes | 200 requests / min per user |
| `/campaigns/:id/start` | 10 requests / hour per user |

---

## Pagination
All list endpoints support:
```
?page=1&limit=50
```
Response always includes `total`, `page`, `pages` (or `limit`).
