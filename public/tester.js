let BASE = 'http://localhost:3000';
let AUTH_TOKEN = '';

// ── Navigation ─────────────────────────────────────────────
function showPage(id) {
  document.querySelectorAll('.page').forEach(p => p.classList.remove('active'));
  document.querySelectorAll('.sb-item').forEach(b => b.classList.remove('active'));
  document.getElementById('page-' + id).classList.add('active');
  event.currentTarget.classList.add('active');
  const titles = {auth:'Auth',health:'Health Check',accounts:'Accounts',contacts:'Contacts',templates:'Templates',campaigns:'Campaigns',inbox:'Inbox',stats:'Stats',credits:'Credits',settings:'Settings',tracking:'Tracking'};
  document.getElementById('page-title').textContent = titles[id] || id;
}

function toggle(head) {
  const body = head.nextElementSibling;
  const chevron = head.querySelector('.chevron');
  body.classList.toggle('open');
  chevron.classList.toggle('open');
}

// ── Core API call ──────────────────────────────────────────
async function callApi(method, path, body, resId) {
  const el = resId ? document.getElementById(resId) : null;
  if (el) el.innerHTML = '<div style="padding:10px;color:#64748b;font-size:12px">Sending...</div>';
  try {
    const headers = { 'Content-Type': 'application/json' };
    if (AUTH_TOKEN) headers['Authorization'] = 'Bearer ' + AUTH_TOKEN;
    const opts = { method, headers };
    if (body && method !== 'GET') opts.body = JSON.stringify(body);
    const res = await fetch(BASE + path, opts);
    const data = await res.json();
    const ok = res.ok;
    if (el) {
      const statusClass = res.status < 300 ? 's2xx' : res.status < 500 ? 's4xx' : 's5xx';
      el.innerHTML = `<div class="response-box"><div class="response-head"><span>Response</span><span class="response-status ${statusClass}">${res.status} ${res.statusText}</span></div><div class="response-body">${JSON.stringify(data, null, 2)}</div></div>`;
    }
    toast(ok ? '✓ ' + res.status + ' OK' : '✗ ' + res.status + ' ' + (data.error || 'Error'), ok ? 'ok' : 'err');
    updateStatus(ok);
    return { ok, data, status: res.status };
  } catch (err) {
    const msg = err.message.includes('fetch') ? 'Cannot connect — is node server.js running?' : err.message;
    if (el) el.innerHTML = `<div class="response-box"><div class="response-head"><span>Error</span><span class="response-status s5xx">FAILED</span></div><div class="response-body" style="color:#f87171">${msg}</div></div>`;
    toast('✗ ' + msg, 'err');
    updateStatus(false);
    return { ok: false };
  }
}

// ── Health ─────────────────────────────────────────────────
async function testHealth() {
  const r = await callApi('GET', '/health', null, 'health-res');
  if (r.ok) {
    document.getElementById('status-dot').style.background = '#10b981';
    document.getElementById('status-text').textContent = 'API Online';
  }
}

function updateStatus(ok) {
  document.getElementById('status-dot').style.background = ok ? '#10b981' : '#ef4444';
  document.getElementById('status-text').textContent = ok ? 'API Online' : 'API Error';
}

// ── Auth ───────────────────────────────────────────────────
function updateTokenDisplay() {
  const el = document.getElementById('token-display');
  if (!el) return;
  if (AUTH_TOKEN) {
    const preview = AUTH_TOKEN.substring(0, 40) + '...';
    el.innerHTML = `<span style="color:#10b981">✓ Token set:</span> <code style="color:#94a3b8;font-size:11px">\`${preview}\`</code>
      <button class="btn btn-small" style="margin-left:8px;padding:2px 8px;font-size:11px" onclick="clearToken()">Clear</button>`;
  } else {
    el.innerHTML = '<span style="color:#ef4444">✗ No token — login first!</span>';
  }
}

function clearToken() {
  AUTH_TOKEN = '';
  updateTokenDisplay();
  toast('Token cleared', 'err');
}

async function register() {
  const body = { email: v('auth-email'), password: v('auth-password'), name: v('auth-name') };
  const r = await callApi('POST', '/v1/auth/register', body, 'auth-res');
  if (r.ok && r.data.token) {
    AUTH_TOKEN = r.data.token;
    updateTokenDisplay();
    toast('✓ Registered & token saved!', 'ok');
  }
}

async function login() {
  const body = { email: v('auth-email'), password: v('auth-password') };
  const r = await callApi('POST', '/v1/auth/login', body, 'auth-res');
  if (r.ok && r.data.token) {
    AUTH_TOKEN = r.data.token;
    updateTokenDisplay();
    toast('✓ Logged in — token saved!', 'ok');
  }
}

async function getMe() {
  await callApi('GET', '/v1/auth/me', null, 'auth-res');
}

function setManualToken() {
  const t = v('manual-token');
  if (!t) { toast('Paste a token first', 'err'); return; }
  AUTH_TOKEN = t;
  updateTokenDisplay();
  toast('✓ Token set manually', 'ok');
}

// ── Accounts ───────────────────────────────────────────────
async function createAccount() {
  const body = {
    name: v('acc-name'), provider: v('acc-provider'), email: v('acc-email'),
    password: v('acc-pass'), smtp_host: v('acc-host') || 'smtp.gmail.com',
    smtp_port: 587, daily_limit: +v('acc-limit') || 500,
    api_key: v('acc-apikey'), api_domain: v('acc-domain')
  };
  await callApi('POST', '/v1/accounts', body, 'acc-create-res');
}

// ── Contacts ───────────────────────────────────────────────
async function addContact() {
  const lid = v('ct-list-id');
  if (!lid) { toast('Enter a List ID first', 'err'); return; }
  const body = { email: v('ct-email'), first_name: v('ct-fname'), last_name: v('ct-lname'), company: v('ct-company'), tags: v('ct-tags') };
  await callApi('POST', `/v1/contacts/lists/${lid}/contacts`, body, 'ct-add-res');
}

// ── Templates ──────────────────────────────────────────────
async function createTemplate() {
  const body = { name: v('tpl-name'), subject: v('tpl-subject'), html: v('tpl-html') };
  await callApi('POST', '/v1/templates', body, 'tpl-create-res');
}

// ── Campaigns ──────────────────────────────────────────────
async function createCampaign() {
  const name = v('camp-name');
  const subject = v('camp-subject');
  const list_id = +v('camp-list');
  const template_id = +v('camp-tpl');

  if (!name) { toast('Enter Campaign Name', 'err'); return; }
  if (!subject) { toast('Enter Subject', 'err'); return; }
  if (!list_id) { toast('Enter Contact List ID', 'err'); return; }
  if (!template_id) { toast('Enter Template ID', 'err'); return; }

  const body = {
    name, subject,
    list_id, template_id,
    track_opens: true, track_clicks: true,
    send_delay_min: +v('camp-dmin') || 10,
    send_delay_max: +v('camp-dmax') || 30
  };
  await callApi('POST', '/v1/campaigns', body, 'camp-create-res');
}

// ── Settings ───────────────────────────────────────────────
async function saveSettings() {
  const body = { default_from_name: v('set-fname'), default_reply_to: v('set-reply'), tracking_domain: v('set-domain'), timezone: v('set-tz') };
  await callApi('PUT', '/v1/settings', body, 'settings-put-res');
}

// ── Tracking ───────────────────────────────────────────────
async function testTrackOpen() {
  const token = v('track-token');
  const res = await fetch(BASE + '/v1/track/open/' + token);
  const status = res.status;
  document.getElementById('track-open-res').innerHTML = `<div class="response-box"><div class="response-head"><span>Response</span><span class="response-status ${status===200?'s2xx':'s4xx'}">${status}</span></div><div class="response-body" style="color:#94a3b8">Returned ${status} — ${status===200?'1x1 pixel GIF (open recorded)':'token not found'}</div></div>`;
  toast(status === 200 ? '✓ Open pixel works!' : '✗ Token not found', status === 200 ? 'ok' : 'err');
}

// ── Helpers ────────────────────────────────────────────────
function v(id) { return document.getElementById(id)?.value?.trim() || ''; }

function toast(msg, type = 'ok') {
  const wrap = document.getElementById('toasts');
  const el = document.createElement('div');
  el.className = `toast ${type}`;
  el.innerHTML = `<span style="flex:1">${msg}</span>`;
  wrap.appendChild(el);
  setTimeout(() => el.remove(), 3500);
}

window.onload = () => {
  testHealth();
  updateTokenDisplay();
};
