-- ProMailer Web — Supabase Database Schema
-- Run this in Supabase SQL editor

-- ─────────────────────────────────────────
-- USERS (handled by Supabase Auth)
-- We just extend with a profile table
-- ─────────────────────────────────────────
CREATE TABLE profiles (
  id          UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  name        TEXT,
  plan        TEXT DEFAULT 'free',
  created_at  TIMESTAMPTZ DEFAULT NOW()
);

-- ─────────────────────────────────────────
-- CREDITS
-- ─────────────────────────────────────────
CREATE TABLE user_credits (
  id         BIGSERIAL PRIMARY KEY,
  user_id    UUID REFERENCES auth.users(id) ON DELETE CASCADE,
  balance    INTEGER DEFAULT 0,
  updated_at TIMESTAMPTZ DEFAULT NOW(),
  UNIQUE(user_id)
);

CREATE TABLE credit_history (
  id         BIGSERIAL PRIMARY KEY,
  user_id    UUID REFERENCES auth.users(id) ON DELETE CASCADE,
  amount     INTEGER NOT NULL,  -- positive = added, negative = deducted
  balance    INTEGER NOT NULL,  -- balance after this transaction
  reason     TEXT,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- Function to deduct credits atomically
CREATE OR REPLACE FUNCTION deduct_credits(p_user_id UUID, p_amount INTEGER, p_reason TEXT)
RETURNS VOID AS $$
DECLARE
  new_balance INTEGER;
BEGIN
  UPDATE user_credits
  SET balance = balance - p_amount, updated_at = NOW()
  WHERE user_id = p_user_id
  RETURNING balance INTO new_balance;

  INSERT INTO credit_history(user_id, amount, balance, reason)
  VALUES (p_user_id, -p_amount, new_balance, p_reason);
END;
$$ LANGUAGE plpgsql;

-- Function to add credits
CREATE OR REPLACE FUNCTION add_credits(p_user_id UUID, p_amount INTEGER, p_reason TEXT)
RETURNS VOID AS $$
DECLARE
  new_balance INTEGER;
BEGIN
  INSERT INTO user_credits(user_id, balance)
  VALUES (p_user_id, p_amount)
  ON CONFLICT (user_id)
  DO UPDATE SET balance = user_credits.balance + p_amount, updated_at = NOW()
  RETURNING balance INTO new_balance;

  INSERT INTO credit_history(user_id, amount, balance, reason)
  VALUES (p_user_id, p_amount, new_balance, p_reason);
END;
$$ LANGUAGE plpgsql;

-- ─────────────────────────────────────────
-- ACCOUNTS (email sending accounts)
-- ─────────────────────────────────────────
CREATE TABLE accounts (
  id           BIGSERIAL PRIMARY KEY,
  user_id      UUID REFERENCES auth.users(id) ON DELETE CASCADE,
  name         TEXT NOT NULL,
  provider     TEXT NOT NULL,  -- gmail, sendgrid, mailgun, ses, smtp
  email        TEXT NOT NULL,
  password     TEXT,           -- encrypted app password or API key
  smtp_host    TEXT,
  smtp_port    INTEGER DEFAULT 587,
  daily_limit  INTEGER DEFAULT 500,
  sent_today   INTEGER DEFAULT 0,
  from_name    TEXT DEFAULT '',
  use_tls      BOOLEAN DEFAULT TRUE,
  active       BOOLEAN DEFAULT TRUE,
  last_reset   DATE DEFAULT CURRENT_DATE,
  created_at   TIMESTAMPTZ DEFAULT NOW()
);

-- ─────────────────────────────────────────
-- CONTACT LISTS
-- ─────────────────────────────────────────
CREATE TABLE contact_lists (
  id         BIGSERIAL PRIMARY KEY,
  user_id    UUID REFERENCES auth.users(id) ON DELETE CASCADE,
  name       TEXT NOT NULL,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- ─────────────────────────────────────────
-- CONTACTS
-- ─────────────────────────────────────────
CREATE TABLE contacts (
  id           BIGSERIAL PRIMARY KEY,
  list_id      BIGINT REFERENCES contact_lists(id) ON DELETE CASCADE,
  user_id      UUID REFERENCES auth.users(id) ON DELETE CASCADE,
  email        TEXT NOT NULL,
  first_name   TEXT DEFAULT '',
  last_name    TEXT DEFAULT '',
  company      TEXT DEFAULT '',
  phone        TEXT DEFAULT '',
  tags         TEXT DEFAULT '',  -- comma separated
  custom1      TEXT DEFAULT '',
  custom2      TEXT DEFAULT '',
  unsubscribed BOOLEAN DEFAULT FALSE,
  bounced      BOOLEAN DEFAULT FALSE,
  created_at   TIMESTAMPTZ DEFAULT NOW(),
  UNIQUE(list_id, email)
);

CREATE INDEX contacts_list_id_idx ON contacts(list_id);
CREATE INDEX contacts_email_idx ON contacts(email);

-- ─────────────────────────────────────────
-- TEMPLATES
-- ─────────────────────────────────────────
CREATE TABLE templates (
  id         BIGSERIAL PRIMARY KEY,
  user_id    UUID REFERENCES auth.users(id) ON DELETE CASCADE,
  name       TEXT NOT NULL,
  subject    TEXT NOT NULL,
  html       TEXT NOT NULL,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- ─────────────────────────────────────────
-- CAMPAIGNS
-- ─────────────────────────────────────────
CREATE TABLE campaigns (
  id                BIGSERIAL PRIMARY KEY,
  user_id           UUID REFERENCES auth.users(id) ON DELETE CASCADE,
  name              TEXT NOT NULL,
  subject           TEXT NOT NULL,
  from_name         TEXT DEFAULT '',
  reply_to          TEXT DEFAULT '',
  list_id           BIGINT REFERENCES contact_lists(id),
  template_id       BIGINT REFERENCES templates(id),
  account_ids       TEXT DEFAULT '[]',  -- JSON array of account IDs
  status            TEXT DEFAULT 'draft',  -- draft, running, paused, completed, cancelled
  track_opens       BOOLEAN DEFAULT TRUE,
  track_clicks      BOOLEAN DEFAULT TRUE,
  send_delay_min    INTEGER DEFAULT 30,
  send_delay_max    INTEGER DEFAULT 120,
  followup_enabled  BOOLEAN DEFAULT FALSE,
  followup_subject  TEXT DEFAULT '',
  followup_html     TEXT DEFAULT '',
  followup_days     INTEGER DEFAULT 3,
  total             INTEGER DEFAULT 0,
  sent              INTEGER DEFAULT 0,
  failed            INTEGER DEFAULT 0,
  opened            INTEGER DEFAULT 0,
  clicked           INTEGER DEFAULT 0,
  bounced           INTEGER DEFAULT 0,
  unsubscribed      INTEGER DEFAULT 0,
  replied           INTEGER DEFAULT 0,
  created_at        TIMESTAMPTZ DEFAULT NOW(),
  started_at        TIMESTAMPTZ,
  finished_at       TIMESTAMPTZ
);

-- ─────────────────────────────────────────
-- CAMPAIGN RECIPIENTS
-- ─────────────────────────────────────────
CREATE TABLE campaign_recipients (
  id           BIGSERIAL PRIMARY KEY,
  campaign_id  BIGINT REFERENCES campaigns(id) ON DELETE CASCADE,
  contact_id   BIGINT REFERENCES contacts(id),
  email        TEXT NOT NULL,
  status       TEXT DEFAULT 'pending',  -- pending, sent, failed, opened, clicked, bounced
  sent_at      TIMESTAMPTZ,
  opened_at    TIMESTAMPTZ,
  clicked_at   TIMESTAMPTZ,
  error        TEXT,
  created_at   TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX recipients_campaign_id_idx ON campaign_recipients(campaign_id);
CREATE INDEX recipients_status_idx ON campaign_recipients(campaign_id, status);

-- Increment campaign stat helper
CREATE OR REPLACE FUNCTION increment_campaign_stat(p_campaign_id BIGINT, p_field TEXT)
RETURNS VOID AS $$
BEGIN
  EXECUTE format('UPDATE campaigns SET %I = %I + 1 WHERE id = $1', p_field, p_field)
  USING p_campaign_id;
END;
$$ LANGUAGE plpgsql;

-- ─────────────────────────────────────────
-- TRACKING TOKENS
-- ─────────────────────────────────────────
CREATE TABLE tracking_tokens (
  id           BIGSERIAL PRIMARY KEY,
  token        TEXT UNIQUE NOT NULL,
  type         TEXT NOT NULL,  -- open, click
  campaign_id  BIGINT REFERENCES campaigns(id) ON DELETE CASCADE,
  recipient_id BIGINT REFERENCES campaign_recipients(id) ON DELETE CASCADE,
  url          TEXT,  -- for click tokens
  fired        BOOLEAN DEFAULT FALSE,
  fired_at     TIMESTAMPTZ,
  created_at   TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX tracking_token_idx ON tracking_tokens(token);

-- ─────────────────────────────────────────
-- INBOX MESSAGES
-- ─────────────────────────────────────────
CREATE TABLE inbox_messages (
  id             BIGSERIAL PRIMARY KEY,
  user_id        UUID REFERENCES auth.users(id) ON DELETE CASCADE,
  account_email  TEXT NOT NULL,
  from_email     TEXT,
  from_name      TEXT,
  subject        TEXT,
  body_text      TEXT,
  body_html      TEXT,
  is_reply       BOOLEAN DEFAULT FALSE,
  campaign_id    BIGINT REFERENCES campaigns(id),
  message_id     TEXT,  -- email Message-ID header (dedup)
  read           BOOLEAN DEFAULT FALSE,
  received_at    TIMESTAMPTZ,
  created_at     TIMESTAMPTZ DEFAULT NOW(),
  UNIQUE(user_id, message_id)
);

-- ─────────────────────────────────────────
-- USER SETTINGS
-- ─────────────────────────────────────────
CREATE TABLE user_settings (
  id                BIGSERIAL PRIMARY KEY,
  user_id           UUID REFERENCES auth.users(id) ON DELETE CASCADE UNIQUE,
  tracking_domain   TEXT DEFAULT '',
  default_from_name TEXT DEFAULT '',
  default_reply_to  TEXT DEFAULT '',
  unsubscribe_text  TEXT DEFAULT 'Click here to unsubscribe',
  timezone          TEXT DEFAULT 'UTC',
  updated_at        TIMESTAMPTZ DEFAULT NOW()
);

-- ─────────────────────────────────────────
-- ROW LEVEL SECURITY (important!)
-- Every user can only see their own data
-- ─────────────────────────────────────────
ALTER TABLE accounts          ENABLE ROW LEVEL SECURITY;
ALTER TABLE contact_lists     ENABLE ROW LEVEL SECURITY;
ALTER TABLE contacts          ENABLE ROW LEVEL SECURITY;
ALTER TABLE templates         ENABLE ROW LEVEL SECURITY;
ALTER TABLE campaigns         ENABLE ROW LEVEL SECURITY;
ALTER TABLE campaign_recipients ENABLE ROW LEVEL SECURITY;
ALTER TABLE inbox_messages    ENABLE ROW LEVEL SECURITY;
ALTER TABLE user_credits      ENABLE ROW LEVEL SECURITY;
ALTER TABLE credit_history    ENABLE ROW LEVEL SECURITY;
ALTER TABLE user_settings     ENABLE ROW LEVEL SECURITY;

-- RLS policies (repeat for each table)
CREATE POLICY "users own accounts" ON accounts
  FOR ALL USING (auth.uid() = user_id);

CREATE POLICY "users own lists" ON contact_lists
  FOR ALL USING (auth.uid() = user_id);

CREATE POLICY "users own contacts" ON contacts
  FOR ALL USING (auth.uid() = user_id);

CREATE POLICY "users own templates" ON templates
  FOR ALL USING (auth.uid() = user_id);

CREATE POLICY "users own campaigns" ON campaigns
  FOR ALL USING (auth.uid() = user_id);

CREATE POLICY "users own inbox" ON inbox_messages
  FOR ALL USING (auth.uid() = user_id);

CREATE POLICY "users own credits" ON user_credits
  FOR ALL USING (auth.uid() = user_id);

CREATE POLICY "users own credit history" ON credit_history
  FOR ALL USING (auth.uid() = user_id);

CREATE POLICY "users own settings" ON user_settings
  FOR ALL USING (auth.uid() = user_id);

-- ─────────────────────────────────────────
-- TRIGGER: auto-create profile + 500 credits on signup
-- ─────────────────────────────────────────
CREATE OR REPLACE FUNCTION handle_new_user()
RETURNS TRIGGER AS $$
BEGIN
  INSERT INTO profiles(id, name) VALUES (NEW.id, NEW.raw_user_meta_data->>'name');
  INSERT INTO user_credits(user_id, balance) VALUES (NEW.id, 500);
  INSERT INTO user_settings(user_id) VALUES (NEW.id);
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION handle_new_user();
