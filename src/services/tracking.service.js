/**
 * tracking.service.js
 * Generate and resolve open/click tracking tokens
 */

import { supabase } from '../config/db.js'
import crypto from 'crypto'

const TRACKING_DOMAIN = process.env.TRACKING_DOMAIN || 'http://localhost:3000'

// ─────────────────────────────────────────────────────────────────
// Generate a unique token
// ─────────────────────────────────────────────────────────────────
function makeToken() {
  return crypto.randomBytes(20).toString('hex')
}

// ─────────────────────────────────────────────────────────────────
// Build tracking links — rewrites html to add open pixel + click tracking
// ─────────────────────────────────────────────────────────────────
export async function buildTrackingLinks(html, { campaign_id, recipient_id, track_opens, track_clicks }) {
  let result = html

  // ── Open tracking pixel ──────────────────────────────────────
  if (track_opens) {
    const token = makeToken()
    await supabase.from('tracking_tokens').insert({
      token, type: 'open', campaign_id, recipient_id
    })
    const pixelUrl = `${TRACKING_DOMAIN}/v1/track/open/${token}`
    const pixel = `<img src="${pixelUrl}" width="1" height="1" alt="" style="display:none" />`

    // Insert before </body> or at end
    if (result.includes('</body>')) {
      result = result.replace('</body>', `${pixel}</body>`)
    } else {
      result += pixel
    }
  }

  // ── Click tracking — rewrite all <a href="..."> links ────────
  if (track_clicks) {
    const linkRegex = /href="(https?:\/\/[^"]+)"/gi
    const matches = [...result.matchAll(linkRegex)]

    for (const match of matches) {
      const originalUrl = match[1]

      // Skip unsubscribe links (already handled separately)
      if (originalUrl.includes('/track/') || originalUrl.includes('unsubscribe')) continue

      const token = makeToken()
      await supabase.from('tracking_tokens').insert({
        token, type: 'click', campaign_id, recipient_id, url: originalUrl
      })
      const trackUrl = `${TRACKING_DOMAIN}/v1/track/click/${token}`
      result = result.replace(`href="${originalUrl}"`, `href="${trackUrl}"`)
    }
  }

  return result
}

// ─────────────────────────────────────────────────────────────────
// Record open event
// ─────────────────────────────────────────────────────────────────
export async function recordOpen(token) {
  const { data } = await supabase
    .from('tracking_tokens')
    .select('*')
    .eq('token', token)
    .eq('type', 'open')
    .single()

  if (!data || data.fired) return null

  // Mark fired
  await supabase.from('tracking_tokens')
    .update({ fired: true, fired_at: new Date().toISOString() })
    .eq('token', token)

  // Update recipient
  await supabase.from('campaign_recipients')
    .update({ status: 'opened', opened_at: new Date().toISOString() })
    .eq('id', data.recipient_id)
    .eq('status', 'sent')  // only update if not already clicked/bounced

  // Increment campaign opened count
  await supabase.rpc('increment_campaign_stat', {
    p_campaign_id: data.campaign_id,
    p_field: 'opened'
  })

  return data
}

// ─────────────────────────────────────────────────────────────────
// Record click event — returns original URL for redirect
// ─────────────────────────────────────────────────────────────────
export async function recordClick(token) {
  const { data } = await supabase
    .from('tracking_tokens')
    .select('*')
    .eq('token', token)
    .eq('type', 'click')
    .single()

  if (!data) return null

  if (!data.fired) {
    await supabase.from('tracking_tokens')
      .update({ fired: true, fired_at: new Date().toISOString() })
      .eq('token', token)

    await supabase.from('campaign_recipients')
      .update({ status: 'clicked', clicked_at: new Date().toISOString() })
      .eq('id', data.recipient_id)

    await supabase.rpc('increment_campaign_stat', {
      p_campaign_id: data.campaign_id,
      p_field: 'clicked'
    })
  }

  return data.url
}

// ─────────────────────────────────────────────────────────────────
// Record unsubscribe
// ─────────────────────────────────────────────────────────────────
export async function recordUnsubscribe(token) {
  const { data } = await supabase
    .from('tracking_tokens')
    .select('*, campaign_recipients(email)')
    .eq('token', token)
    .single()

  if (!data) return null

  const email = data.campaign_recipients?.email
  if (email) {
    // Mark contact as unsubscribed
    await supabase.from('contacts')
      .update({ unsubscribed: true })
      .eq('email', email)

    // Update recipient status
    await supabase.from('campaign_recipients')
      .update({ status: 'unsubscribed' })
      .eq('id', data.recipient_id)

    await supabase.rpc('increment_campaign_stat', {
      p_campaign_id: data.campaign_id,
      p_field: 'unsubscribed'
    })
  }

  return { email }
}
