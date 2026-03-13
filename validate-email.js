/**
 * validate-email.js
 * Ported from Python validate_email_format()
 * Basic RFC format check — fast, no network calls
 */

const CATCH_ALL_RULES = {
  'gmail.com':      { min: 1, max: 30, pattern: /^[a-z0-9]([a-z0-9.]*[a-z0-9])?$/, noConsecDots: true },
  'googlemail.com': { min: 1, max: 30, pattern: /^[a-z0-9]([a-z0-9.]*[a-z0-9])?$/, noConsecDots: true },
  'yahoo.com':      { min: 4, max: 32, pattern: /^[a-z][a-z0-9._-]*[a-z0-9]$/ },
  'yahoo.co.uk':    { min: 4, max: 32, pattern: /^[a-z][a-z0-9._-]*[a-z0-9]$/ },
  'ymail.com':      { min: 4, max: 32, pattern: /^[a-z][a-z0-9._-]*[a-z0-9]$/ },
  'outlook.com':    { min: 1, max: 64, pattern: /^[a-z0-9][a-z0-9._-]*[a-z0-9]$/ },
  'hotmail.com':    { min: 1, max: 64, pattern: /^[a-z0-9][a-z0-9._-]*[a-z0-9]$/ },
  'live.com':       { min: 1, max: 64, pattern: /^[a-z0-9][a-z0-9._-]*[a-z0-9]$/ },
  'icloud.com':     { min: 3, max: 20, pattern: /^[a-z0-9][a-z0-9._-]*[a-z0-9]$/ },
  'me.com':         { min: 3, max: 20, pattern: /^[a-z0-9][a-z0-9._-]*[a-z0-9]$/ },
  'protonmail.com': { min: 1, max: 40, pattern: /^[a-z0-9][a-z0-9._-]*[a-z0-9]$/ },
  'proton.me':      { min: 1, max: 40, pattern: /^[a-z0-9][a-z0-9._-]*[a-z0-9]$/ },
}

export function validateEmailFormat(email) {
  const e = (email || '').trim().toLowerCase()

  if (!e)          return { ok: false, reason: 'Empty email address' }
  if (e.length > 320) return { ok: false, reason: 'Email too long (max 320 chars)' }
  if ((e.match(/@/g) || []).length !== 1) return { ok: false, reason: 'Must have exactly one @' }

  const [local, domain] = e.split('@')

  if (!local)              return { ok: false, reason: 'Nothing before @' }
  if (local.length > 64)   return { ok: false, reason: `Local part too long: ${local.length} chars` }
  if (local.includes('..'))return { ok: false, reason: 'Consecutive dots not allowed in local part' }
  if (local.startsWith('.') || local.endsWith('.')) return { ok: false, reason: 'Local part cannot start or end with a dot' }
  if (!domain || !domain.includes('.')) return { ok: false, reason: `Invalid domain: ${domain}` }

  const parts = domain.split('.')
  if (parts.some(p => p.length === 0)) return { ok: false, reason: `Domain has empty part: ${domain}` }
  if (parts[parts.length - 1].length < 2) return { ok: false, reason: `TLD too short: ${parts[parts.length - 1]}` }

  // Known provider format rules
  const rules = CATCH_ALL_RULES[domain]
  if (rules) {
    if (local.length < rules.min) return { ok: false, reason: `Username too short for ${domain} (min ${rules.min})` }
    if (local.length > rules.max) return { ok: false, reason: `Username too long for ${domain} (max ${rules.max})` }
    if (!rules.pattern.test(local)) return { ok: false, reason: `Invalid username format for ${domain}: '${local}'` }
    if (rules.noConsecDots && local.includes('..')) return { ok: false, reason: `Consecutive dots not allowed in ${domain}` }
  }

  return { ok: true, reason: 'ok' }
}
