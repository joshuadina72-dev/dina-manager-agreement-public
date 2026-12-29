CREATE TABLE IF NOT EXISTS manager_agreements (
  id SMALLINT PRIMARY KEY CHECK (id = 1),
  agreement_date DATE NOT NULL DEFAULT CURRENT_DATE,
  manager_name TEXT NOT NULL,
  manager_email TEXT NOT NULL,
  manager_phone TEXT NOT NULL,
  manager_address TEXT NOT NULL,
  manager_signature TEXT,
  manager_signed_at TIMESTAMPTZ,
  owner_signature TEXT,
  owner_signed_at TIMESTAMPTZ,
  maintenance_mode BOOLEAN NOT NULL DEFAULT false,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

INSERT INTO manager_agreements (id, manager_name, manager_email, manager_phone, manager_address)
VALUES (1, '', '', '', '')
ON CONFLICT (id) DO NOTHING;

CREATE TABLE IF NOT EXISTS app_settings (
  id SMALLINT PRIMARY KEY CHECK (id = 1),
  manager_password_salt TEXT,
  manager_password_hash TEXT,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

INSERT INTO app_settings (id) VALUES (1)
ON CONFLICT (id) DO NOTHING;

CREATE TABLE IF NOT EXISTS site_visitors (
  visitor_id TEXT PRIMARY KEY,
  browser_name TEXT NOT NULL,
  device_type TEXT NOT NULL,
  first_seen_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  last_seen_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  visit_count INTEGER NOT NULL DEFAULT 1
);
