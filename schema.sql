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
