/**
 * email.service.js
 * Ported from ProMailer Python — supports Gmail/SMTP/SES, SendGrid, Mailgun
 */

import nodemailer from 'nodemailer'
import { validateEmailFormat } from '../utils/validate-email.js'

// ─────────────────────────────────────────────────────────────────
// SMTP connect (Gmail / SMTP / SES)
// ─────────────────────────────────────────────────────────────────
function buildSmtpTransport(account) {
  const security = (account.smtp_security || 'tls').toLowerCase()

  if (security === 'ssl') {
    return nodemailer.createTransport({
      host: account.smtp_host,
      port: parseInt(account.smtp_port) || 465,
      secure: true,
      auth: {
        user: account.username || account.email,
        pass: account.password
      },
      connectionTimeout: 20000,
      greetingTimeout: 15000
    })
  } else {
    return nodemailer.createTransport({
      host: account.smtp_host,
      port: parseInt(account.smtp_port) || 587,
      secure: false,
      requireTLS: true,
      auth: {
        user: account.username || account.email,
        pass: account.password
      },
      connectionTimeout: 20000,
      greetingTimeout: 15000
    })
  }
}

// ─────────────────────────────────────────────────────────────────
// Test connection (verify account is working)
// ─────────────────────────────────────────────────────────────────
export async function testConnection(account) {
  const type = account.provider || account.account_type

  if (['gmail', 'smtp', 'ses'].includes(type)) {
    try {
      const transport = buildSmtpTransport(account)
      await transport.verify()
      transport.close()
      return { success: true, message: `Connected to ${account.smtp_host} successfully!` }
    } catch (err) {
      if (err.responseCode === 535 || err.code === 'EAUTH') {
        return {
          success: false,
          message: 'Authentication failed.\n\nGmail users: use App Password, NOT your regular password.\nGo to: myaccount.google.com > Security > App Passwords'
        }
      }
      return { success: false, message: `Connection error: ${err.message}` }
    }
  }

  if (type === 'sendgrid') {
    try {
      const res = await fetch('https://api.sendgrid.com/v3/user/profile', {
        headers: { Authorization: `Bearer ${account.api_key}` }
      })
      return res.ok
        ? { success: true, message: 'SendGrid API key is valid!' }
        : { success: false, message: `SendGrid returned ${res.status}` }
    } catch (err) {
      return { success: false, message: `SendGrid error: ${err.message}` }
    }
  }

  if (type === 'mailgun') {
    try {
      const cred = Buffer.from(`api:${account.api_key}`).toString('base64')
      const res = await fetch(`https://api.mailgun.net/v3/domains/${account.api_domain}`, {
        headers: { Authorization: `Basic ${cred}` }
      })
      return res.ok
        ? { success: true, message: 'Mailgun domain active!' }
        : { success: false, message: `Mailgun returned ${res.status}` }
    } catch (err) {
      return { success: false, message: `Mailgun error: ${err.message}` }
    }
  }

  return { success: false, message: 'Unknown account type' }
}

// ─────────────────────────────────────────────────────────────────
// Send test email
// ─────────────────────────────────────────────────────────────────
export async function sendTestEmail(account, to) {
  const sender = account.name || account.email
  const html = `
    <div style="font-family:Arial;padding:24px;background:#f4f4f4">
      <div style="background:#fff;padding:24px;border-radius:8px;max-width:500px;margin:auto">
        <h2 style="color:#2563eb">ProMailer Test Email</h2>
        <p>Account <strong>${account.email}</strong> is working correctly!</p>
        <p style="color:#888;font-size:12px">Sent via ${account.provider || account.account_type}</p>
      </div>
    </div>`
  const plain = `ProMailer test. Account ${account.email} works!`

  return sendEmail(account, {
    to,
    from_name: sender,
    subject: 'ProMailer Test Email',
    html,
    plain
  })
}

// ─────────────────────────────────────────────────────────────────
// Main send function — all providers
// ─────────────────────────────────────────────────────────────────
export async function sendEmail(account, { to, from_name, reply_to, subject, html, plain }) {
  // 1. Format check
  const { ok, reason } = validateEmailFormat(to)
  if (!ok) return { success: false, error: `Invalid email format — ${reason}` }

  // 2. Content checks
  if (!html?.trim()) return { success: false, error: 'Email body is empty' }
  if (!subject?.trim()) return { success: false, error: 'Email subject is empty' }

  // 3. Check for unresolved merge tags
  const leftover = [...(html + subject).matchAll(/\{\{[^}]+\}\}/g)].map(m => m[0])
  if (leftover.length) {
    return { success: false, error: `Unresolved template tokens: ${[...new Set(leftover)].slice(0, 4).join(', ')}` }
  }

  const sender   = from_name || account.from_name || account.name || account.email
  const type     = account.provider || account.account_type
  const textBody = plain || html.replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim()

  try {
    // ── Gmail / SMTP / SES ──────────────────────────────────────
    if (['gmail', 'smtp', 'ses'].includes(type)) {
      const transport = buildSmtpTransport(account)

      const mailOptions = {
        from: `"${sender}" <${account.email}>`,
        to,
        subject,
        text: textBody,
        html,
        headers: {
          'Message-ID': `<${Date.now()}.${Math.random().toString(36).slice(2)}@promailer>`
        }
      }

      if (reply_to) mailOptions.replyTo = reply_to

      // List-Unsubscribe header (Gmail/Yahoo/Outlook show native Unsubscribe button)
      const unsubMatch = html.match(/href="([^"]+\/track\/unsubscribe\/[^"]+)"/)
      if (unsubMatch) {
        mailOptions.headers['List-Unsubscribe'] = `<${unsubMatch[1]}>, <mailto:${account.email}?subject=Unsubscribe>`
        mailOptions.headers['List-Unsubscribe-Post'] = 'List-Unsubscribe=One-Click'
      }

      const info = await transport.sendMail(mailOptions)
      transport.close()
      return { success: true, messageId: info.messageId }
    }

    // ── SendGrid ────────────────────────────────────────────────
    if (type === 'sendgrid') {
      const payload = {
        personalizations: [{ to: [{ email: to }] }],
        from: { email: account.email, name: sender },
        subject,
        content: [
          { type: 'text/plain', value: textBody },
          { type: 'text/html',  value: html }
        ]
      }
      if (reply_to) payload.reply_to = { email: reply_to }

      const res = await fetch('https://api.sendgrid.com/v3/mail/send', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${account.api_key}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify(payload)
      })

      if (![200, 202].includes(res.status)) {
        const errBody = await res.text()
        return { success: false, error: `SendGrid error ${res.status}: ${errBody.slice(0, 200)}` }
      }
      return { success: true }
    }

    // ── Mailgun ─────────────────────────────────────────────────
    if (type === 'mailgun') {
      const cred = Buffer.from(`api:${account.api_key}`).toString('base64')
      const params = new URLSearchParams({
        from: `${sender} <${account.email}>`,
        to,
        subject,
        text: textBody,
        html
      })
      if (reply_to) params.set('h:Reply-To', reply_to)

      const res = await fetch(`https://api.mailgun.net/v3/${account.api_domain}/messages`, {
        method: 'POST',
        headers: {
          Authorization: `Basic ${cred}`,
          'Content-Type': 'application/x-www-form-urlencoded'
        },
        body: params.toString()
      })

      if (res.status !== 200) {
        const errBody = await res.text()
        return { success: false, error: `Mailgun error ${res.status}: ${errBody.slice(0, 200)}` }
      }
      return { success: true }
    }

    return { success: false, error: `Unknown provider: ${type}` }

  } catch (err) {
    // Map nodemailer SMTP errors to friendly messages (mirrors Python behavior)
    if (err.code === 'EAUTH')        return { success: false, error: `Auth failed — check App Password. (${err.message})` }
    if (err.code === 'ECONNREFUSED') return { success: false, error: `Connection refused — check host/port. (${err.message})` }
    if (err.code === 'ETIMEDOUT')    return { success: false, error: `Connection timed out. (${err.message})` }
    if (err.responseCode === 550)    return { success: false, error: `Recipient rejected (550): ${err.response}` }
    if (err.responseCode === 553)    return { success: false, error: `Mailbox name invalid (553): ${err.response}` }
    return { success: false, error: `Send failed: ${err.message}` }
  }
}

// ─────────────────────────────────────────────────────────────────
// Spam score checker (ported from Python)
// ─────────────────────────────────────────────────────────────────
const SPAM_WORDS = [
  'free','winner','won','congratulations','prize','cash','guarantee',
  'earn money','make money','work from home','click here','act now',
  'limited time','special offer','buy now','urgent','fast cash',
  'no obligation','credit card','lose weight','miracle','dear friend',
  'you have been selected','pre-approved','no credit check','order now',
  'risk free','100% free','absolutely free','increase sales'
]

export function checkSpamScore(subject, html) {
  const flags = []
  let score = 0
  const text = (subject + ' ' + html.replace(/<[^>]+>/g, ' ')).toLowerCase()

  for (const word of SPAM_WORDS) {
    if (text.includes(word)) {
      flags.push({ rule: `SPAM_WORD_${word.toUpperCase().replace(/ /g, '_')}`, description: `Contains spam word: "${word}"`, score: 0.5 })
      score += 0.5
    }
  }

  // ALL CAPS in subject
  const capsWords = subject.match(/\b[A-Z]{4,}\b/g)
  if (capsWords?.length > 1) {
    flags.push({ rule: 'SUBJECT_ALL_CAPS', description: 'Subject contains multiple ALL CAPS words', score: 1.5 })
    score += 1.5
  }

  // Too many exclamation marks
  const exclamations = (subject.match(/!/g) || []).length
  if (exclamations > 1) {
    flags.push({ rule: 'EXCESSIVE_EXCLAMATION', description: 'Too many exclamation marks in subject', score: 1.0 })
    score += 1.0
  }

  // No unsubscribe link
  if (!html.toLowerCase().includes('unsubscribe')) {
    flags.push({ rule: 'MISSING_UNSUBSCRIBE', description: 'No unsubscribe link found', score: 1.2 })
    score += 1.2
  }

  // Images only (no real text)
  const textOnly = html.replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim()
  if (textOnly.length < 50 && (html.match(/<img/gi) || []).length > 0) {
    flags.push({ rule: 'IMAGE_ONLY', description: 'Email is mostly images with little text', score: 2.0 })
    score += 2.0
  }

  score = Math.round(score * 10) / 10
  const status = score === 0 ? 'excellent' : score < 2 ? 'good' : score < 5 ? 'warning' : 'poor'

  return { score, max_score: 10, status, flags }
}
