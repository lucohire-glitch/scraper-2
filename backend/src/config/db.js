import pg from 'pg';
import { env } from './env.js';

export const pool = new pg.Pool({
  connectionString: env.databaseUrl,
  ssl: { rejectUnauthorized: false },
  max: 8,
  idleTimeoutMillis: 15000,
  connectionTimeoutMillis: 10000,
});

export async function initSchema() {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS candidates (
      id SERIAL PRIMARY KEY,
      name TEXT NOT NULL,
      email TEXT UNIQUE NOT NULL,
      mobile TEXT,
      password_hash TEXT NOT NULL,
      title TEXT,
      city TEXT,
      state TEXT,
      profile JSONB DEFAULT '{}'::jsonb,
      created_at TIMESTAMPTZ DEFAULT now()
    );
    CREATE TABLE IF NOT EXISTS recruiters (
      id SERIAL PRIMARY KEY,
      name TEXT NOT NULL,
      email TEXT UNIQUE NOT NULL,
      mobile TEXT,
      password_hash TEXT NOT NULL,
      role_title TEXT,
      company TEXT,
      city TEXT,
      state TEXT,
      profile JSONB DEFAULT '{}'::jsonb,
      created_at TIMESTAMPTZ DEFAULT now()
    );
    CREATE TABLE IF NOT EXISTS admins (
      id SERIAL PRIMARY KEY,
      name TEXT NOT NULL,
      email TEXT UNIQUE NOT NULL,
      password_hash TEXT NOT NULL,
      role TEXT DEFAULT 'admin',
      created_at TIMESTAMPTZ DEFAULT now()
    );
    CREATE TABLE IF NOT EXISTS site_settings (
      key TEXT PRIMARY KEY,
      value JSONB NOT NULL,
      updated_at TIMESTAMPTZ DEFAULT now()
    );
    CREATE TABLE IF NOT EXISTS visitor_pings (
      id TEXT PRIMARY KEY,
      ip_address TEXT,
      last_seen_at TIMESTAMPTZ DEFAULT now()
    );
    CREATE INDEX IF NOT EXISTS idx_visitor_pings_seen ON visitor_pings (last_seen_at);
    CREATE TABLE IF NOT EXISTS payments (
      id SERIAL PRIMARY KEY,
      user_id INTEGER,
      user_email TEXT,
      user_role TEXT,
      plan_id TEXT,
      plan_name TEXT NOT NULL,
      amount INTEGER NOT NULL,
      currency TEXT DEFAULT 'INR',
      razorpay_order_id TEXT UNIQUE NOT NULL,
      razorpay_payment_id TEXT,
      razorpay_signature TEXT,
      status TEXT DEFAULT 'created',
      receipt TEXT,
      created_at TIMESTAMPTZ DEFAULT now(),
      updated_at TIMESTAMPTZ DEFAULT now()
    );
    CREATE UNIQUE INDEX IF NOT EXISTS idx_candidates_mobile ON candidates(mobile) WHERE mobile IS NOT NULL;
    CREATE UNIQUE INDEX IF NOT EXISTS idx_recruiters_mobile ON recruiters(mobile) WHERE mobile IS NOT NULL;

    -- Subscription, Expiry & Auto-Renew columns
    ALTER TABLE candidates ADD COLUMN IF NOT EXISTS is_paid BOOLEAN DEFAULT FALSE;
    ALTER TABLE candidates ADD COLUMN IF NOT EXISTS plan TEXT;
    ALTER TABLE candidates ADD COLUMN IF NOT EXISTS plan_expires_at TIMESTAMPTZ;
    ALTER TABLE candidates ADD COLUMN IF NOT EXISTS auto_renew BOOLEAN DEFAULT TRUE;
    ALTER TABLE candidates ADD COLUMN IF NOT EXISTS last_renewed_at TIMESTAMPTZ;

    ALTER TABLE recruiters ADD COLUMN IF NOT EXISTS is_paid BOOLEAN DEFAULT FALSE;
    ALTER TABLE recruiters ADD COLUMN IF NOT EXISTS plan TEXT;
    ALTER TABLE recruiters ADD COLUMN IF NOT EXISTS plan_expires_at TIMESTAMPTZ;
    ALTER TABLE recruiters ADD COLUMN IF NOT EXISTS auto_renew BOOLEAN DEFAULT TRUE;
    ALTER TABLE recruiters ADD COLUMN IF NOT EXISTS last_renewed_at TIMESTAMPTZ;

    ALTER TABLE payments ADD COLUMN IF NOT EXISTS is_auto_renew BOOLEAN DEFAULT FALSE;
    ALTER TABLE payments ADD COLUMN IF NOT EXISTS expires_at TIMESTAMPTZ;
    ALTER TABLE payments ADD COLUMN IF NOT EXISTS guest_email TEXT;

    CREATE TABLE IF NOT EXISTS site_pages (
      slug TEXT PRIMARY KEY,
      title TEXT NOT NULL,
      content TEXT NOT NULL DEFAULT '',
      updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
    );

    CREATE TABLE IF NOT EXISTS contact_messages (
      id SERIAL PRIMARY KEY,
      name TEXT NOT NULL,
      email TEXT NOT NULL,
      mobile TEXT,
      topic TEXT NOT NULL DEFAULT 'General',
      message TEXT NOT NULL,
      ip TEXT,
      is_read BOOLEAN NOT NULL DEFAULT FALSE,
      created_at TIMESTAMPTZ NOT NULL DEFAULT now()
    );

    -- Plan uses and user credits tracking
    CREATE TABLE IF NOT EXISTS plans (
      id SERIAL PRIMARY KEY,
      name TEXT NOT NULL,
      category TEXT NOT NULL DEFAULT 'candidate',
      price_amount TEXT NOT NULL,
      price_unit TEXT NOT NULL DEFAULT '/month',
      description TEXT,
      features JSONB DEFAULT '[]'::jsonb,
      badge TEXT,
      cta_text TEXT DEFAULT 'Choose Plan',
      why_text TEXT,
      is_popular BOOLEAN DEFAULT false,
      is_active BOOLEAN DEFAULT true,
      sort_order INTEGER DEFAULT 0,
      total_uses INTEGER DEFAULT 5,
      created_at TIMESTAMPTZ DEFAULT now(),
      updated_at TIMESTAMPTZ DEFAULT now()
    );
    ALTER TABLE plans ADD COLUMN IF NOT EXISTS total_uses INTEGER DEFAULT 5;

    ALTER TABLE candidates ADD COLUMN IF NOT EXISTS credits_total INTEGER DEFAULT 0;
    ALTER TABLE candidates ADD COLUMN IF NOT EXISTS credits_used INTEGER DEFAULT 0;
    ALTER TABLE candidates ADD COLUMN IF NOT EXISTS credits_remaining INTEGER DEFAULT 0;

    ALTER TABLE recruiters ADD COLUMN IF NOT EXISTS credits_total INTEGER DEFAULT 0;
    ALTER TABLE recruiters ADD COLUMN IF NOT EXISTS credits_used INTEGER DEFAULT 0;
    ALTER TABLE recruiters ADD COLUMN IF NOT EXISTS credits_remaining INTEGER DEFAULT 0;

    CREATE TABLE IF NOT EXISTS user_credits (
      id SERIAL PRIMARY KEY,
      user_id INTEGER,
      user_email TEXT NOT NULL,
      user_role TEXT DEFAULT 'candidate',
      plan_id INTEGER REFERENCES plans(id) ON DELETE SET NULL,
      plan_name TEXT NOT NULL,
      total_credits INTEGER NOT NULL DEFAULT 0,
      used_credits INTEGER NOT NULL DEFAULT 0,
      remaining_credits INTEGER NOT NULL DEFAULT 0,
      payment_id TEXT,
      created_at TIMESTAMPTZ DEFAULT now(),
      updated_at TIMESTAMPTZ DEFAULT now()
    );
    CREATE INDEX IF NOT EXISTS idx_user_credits_email ON user_credits(LOWER(user_email));
    CREATE INDEX IF NOT EXISTS idx_user_credits_user_id ON user_credits(user_id);

    CREATE TABLE IF NOT EXISTS usage_logs (
      id SERIAL PRIMARY KEY,
      user_id INTEGER,
      user_email TEXT NOT NULL,
      action_type TEXT NOT NULL DEFAULT 'resume_analysis',
      credits_deducted INTEGER NOT NULL DEFAULT 1,
      credits_before INTEGER NOT NULL,
      credits_after INTEGER NOT NULL,
      metadata JSONB DEFAULT '{}'::jsonb,
      created_at TIMESTAMPTZ DEFAULT now()
    );
    CREATE INDEX IF NOT EXISTS idx_usage_logs_email ON usage_logs(LOWER(user_email));

    -- Ensure all existing paid users have auto_renew active (unless explicitly disabled) and a valid plan_expires_at
    UPDATE candidates 
    SET auto_renew = TRUE 
    WHERE is_paid = TRUE AND auto_renew IS NULL;

    UPDATE candidates 
    SET plan_expires_at = NOW() + INTERVAL '30 days' 
    WHERE is_paid = TRUE AND plan_expires_at IS NULL;

    UPDATE recruiters 
    SET auto_renew = TRUE 
    WHERE is_paid = TRUE AND auto_renew IS NULL;

    UPDATE recruiters 
    SET plan_expires_at = NOW() + INTERVAL '30 days' 
    WHERE is_paid = TRUE AND plan_expires_at IS NULL;
  `);
}
