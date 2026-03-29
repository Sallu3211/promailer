/**
 * imap.service.js
 * Fetch inbox via IMAP — ported from Python ProMailer
 * Supports Gmail and custom SMTP accounts
 */

import Imap from 'imap'
import { simpleParser } from 'mailparser'
import { supabase } from '../config/db.js'

// ─────────────────────────────────────────────────────────────────
// Build IMAP config from account
// ─────────────────────────────────────────────────────────────────
function buildImapConfig(account) {
  const type = account.provider || account.account_type

  if (type === 'gmail') {
    return {
      user: account.email,
      password: account.password,
      host: 'imap.gmail.com',
      port: 993,
      tls: true,
      tlsOptions: { rejectUnauthorized: true }
    }
  }

  if (type === 'smtp') {
    // Derive IMAP host from SMTP host (same logic as Python)
    let imapHost = account.smtp_host || ''
    imapHost = imapHost.replace(/^smtp\./, 'imap.').replace(/^mail\./, 'imap.')
    if (!imapHost) {
      const domain = account.email.split('@')[1]
      imapHost = `imap.${domain}`
    }

    const security = (account.smtp_security || 'tls').toLowerCase()
    return {
      user: account.username || account.email,
      password: account.password,
      host: imapHost,
      port: security === 'ssl' ? 993 : 143,
      tls: security === 'ssl',
      tlsOptions: { rejectUnauthorized: false }
    }
  }

  throw new Error(`IMAP not supported for account type: ${type}`)
}

// ─────────────────────────────────────────────────────────────────
// Bounce detection (ported from Python _is_ndr_message)
// ─────────────────────────────────────────────────────────────────
const BOUNCE_SENDERS  = ['mailer-daemon', 'postmaster@', 'mail delivery', 'delivery subsystem', 'mail system']
const BOUNCE_SUBJECTS = ['delivery status notification', 'delivery failure', 'undelivered mail',
  'mail delivery failed', 'failure notice', 'returned mail', 'undeliverable',
  'could not be delivered', 'delivery notification', 'permanent failure', 'message not delivered']

function isNDR(fromEmail, fromName, subject) {
  const fe = (fromEmail || '').toLowerCase()
  const fn = (fromName  || '').toLowerCase()
  const sb = (subject   || '').toLowerCase()
  return BOUNCE_SENDERS.some(s => fe.includes(s) || fn.includes(s)) ||
         BOUNCE_SUBJECTS.some(s => sb.includes(s))
}

// ─────────────────────────────────────────────────────────────────
// Extract bounced email from NDR body (ported from Python)
// ─────────────────────────────────────────────────────────────────
function extractBouncedEmail(body) {
  if (!body) return null

  // RFC 3464 DSN headers (most reliable)
  const dsn1 = body.match(/Final-Recipient\s*:\s*rfc822\s*;\s*([a-zA-Z0-9._%+\-]+@[a-zA-Z0-9.\-]+\.[a-zA-Z]{2,})/i)
  if (dsn1) return dsn1[1].trim().toLowerCase()

  const dsn2 = body.match(/Original-Recipient\s*:\s*rfc822\s*;\s*([a-zA-Z0-9._%+\-]+@[a-zA-Z0-9.\-]+\.[a-zA-Z]{2,})/i)
  if (dsn2) return dsn2[1].trim().toLowerCase()

  // Common patterns
  const patterns = [
    /<([a-zA-Z0-9._%+\-]+@[a-zA-Z0-9.\-]+\.[a-zA-Z]{2,})>/,
    /address\s+([a-zA-Z0-9._%+\-]+@[a-zA-Z0-9.\-]+\.[a-zA-Z]{2,})/i,
    /recipient\s+([a-zA-Z0-9._%+\-]+@[a-zA-Z0-9.\-]+\.[a-zA-Z]{2,})/i,
    /550[^\n]*?([a-zA-Z0-9._%+\-]+@[a-zA-Z0-9.\-]+\.[a-zA-Z]{2,})/i,
  ]
  for (const pat of patterns) {
    const m = body.match(pat)
    if (m) return m[1].trim().toLowerCase()
  }

  // Last resort: first email in body
  const all = body.match(/([a-zA-Z0-9._%+\-]+@[a-zA-Z0-9.\-]+\.[a-zA-Z]{2,})/g)
  return all?.[0]?.toLowerCase() || null
}

// ─────────────────────────────────────────────────────────────────
// Fetch inbox for one account
// ─────────────────────────────────────────────────────────────────
export async function fetchInboxForAccount(account, userId, maxMsgs = 50) {
  const type = account.provider || account.account_type

  // SendGrid and Mailgun don't support IMAP
  if (['sendgrid', 'mailgun'].includes(type)) {
    return { count: 0, error: null }
  }

  let config
  try {
    config = buildImapConfig(account)
  } catch (err) {
    return { count: 0, error: err.message }
  }

  return new Promise((resolve) => {
    const imap = new Imap(config)
    let countNew = 0

    imap.once('error', (err) => {
      resolve({ count: 0, error: `IMAP connection error: ${err.message}` })
    })

    imap.once('ready', () => {
      imap.openBox('INBOX', true, async (err, box) => {
        if (err) {
          imap.end()
          return resolve({ count: 0, error: `Could not open inbox: ${err.message}` })
        }

        // Fetch last N messages
        const total = box.messages.total
        if (total === 0) {
          imap.end()
          return resolve({ count: 0, error: null })
        }

        const start = Math.max(1, total - maxMsgs + 1)
        const fetch = imap.seq.fetch(`${start}:*`, { bodies: '', struct: true })
        const messages = []

        fetch.on('message', (msg) => {
          let rawBuffer = []
          msg.on('body', (stream) => {
            stream.on('data', (chunk) => rawBuffer.push(chunk))
            stream.once('end', () => {
              messages.push(Buffer.concat(rawBuffer))
            })
          })
        })

        fetch.once('error', (err) => {
          imap.end()
          resolve({ count: 0, error: `Fetch error: ${err.message}` })
        })

        fetch.once('end', async () => {
          imap.end()

          for (const raw of messages) {
            try {
              const parsed = await simpleParser(raw)

              const fromEmail = parsed.from?.value?.[0]?.address || ''
              const fromName  = parsed.from?.value?.[0]?.name    || ''
              const subject   = parsed.subject || ''
              const bodyText  = parsed.text?.trim().slice(0, 2000) || ''
              const bodyHtml  = parsed.html  || ''
              const messageId = parsed.messageId || ''
              const receivedAt = parsed.date?.toISOString() || new Date().toISOString()

              // Check if it's a bounce-back
              const bounce = isNDR(fromEmail, fromName, subject)
              if (bounce) {
                const bouncedEmail = extractBouncedEmail(bodyText)
                if (bouncedEmail) {
                  await supabase
                    .from('contacts')
                    .update({ bounced: true })
                    .eq('user_id', userId)
                    .eq('email', bouncedEmail)
                }
              }

              // Detect if it's a reply to one of our campaigns
              // Look for campaign_id in headers or references
              let campaignId = null
              const refs = parsed.references || []
              // Our sent emails have message IDs containing campaign info — could extend this

              // Save to DB (upsert by message_id to avoid duplicates)
              const { error } = await supabase
                .from('inbox_messages')
                .upsert({
                  user_id: userId,
                  account_email: account.email,
                  from_email: fromEmail,
                  from_name: fromName,
                  subject,
                  body_text: bodyText,
                  body_html: bodyHtml,
                  is_reply: !bounce && !!refs.length,
                  campaign_id: campaignId,
                  message_id: messageId,
                  read: false,
                  received_at: receivedAt
                }, { onConflict: 'user_id,message_id', ignoreDuplicates: true })

              if (!error) countNew++

            } catch (parseErr) {
              console.error('[IMAP] Parse error:', parseErr.message)
            }
          }

          resolve({ count: countNew, error: null })
        })
      })
    })

    imap.connect()
  })
}

// ─────────────────────────────────────────────────────────────────
// Fetch inbox for ALL accounts of a user
// ─────────────────────────────────────────────────────────────────
export async function fetchAllInboxes(userId) {
  const { data: accounts } = await supabase
    .from('accounts')
    .select('*')
    .eq('user_id', userId)
    .eq('active', true)

  if (!accounts?.length) return { total: 0 }

  let total = 0
  const results = []

  for (const account of accounts) {
    const { count, error } = await fetchInboxForAccount(account, userId)
    total += count
    results.push({ account: account.email, count, error })
  }

  return { total, results }
}
