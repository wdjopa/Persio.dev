CREATE TABLE IF NOT EXISTS databases (
  id text PRIMARY KEY,
  name text NOT NULL,
  description text NOT NULL DEFAULT '',
  owner_hash text,
  claim_hash text UNIQUE,
  demo boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS by_owner ON databases(owner_hash);

CREATE TABLE IF NOT EXISTS collections (
  database_id text REFERENCES databases ON DELETE CASCADE,
  name text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (database_id, name)
);

CREATE TABLE IF NOT EXISTS documents (
  database_id text NOT NULL,
  collection text NOT NULL,
  id text NOT NULL,
  data jsonb NOT NULL,
  version int NOT NULL DEFAULT 1,
  deleted boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (database_id, collection, id),
  FOREIGN KEY (database_id, collection) REFERENCES collections ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS active_documents_recent
  ON documents(database_id, collection, updated_at DESC, id) WHERE NOT deleted;
CREATE INDEX IF NOT EXISTS active_documents_export
  ON documents(database_id, collection, created_at, id) WHERE NOT deleted;

CREATE TABLE IF NOT EXISTS access_tokens (
  id text PRIMARY KEY,
  database_id text NOT NULL REFERENCES databases ON DELETE CASCADE,
  name text NOT NULL,
  prefix text NOT NULL,
  digest text UNIQUE NOT NULL,
  scope text,
  permissions text[] NOT NULL,
  admin boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (database_id, scope) REFERENCES collections
);

CREATE TABLE IF NOT EXISTS document_versions (
  database_id text NOT NULL,
  collection text NOT NULL,
  document_id text NOT NULL,
  version int NOT NULL,
  data jsonb NOT NULL,
  deleted boolean NOT NULL,
  actor text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (database_id, collection, document_id, version),
  FOREIGN KEY (database_id, collection, document_id) REFERENCES documents ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS audit_logs (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  database_id text NOT NULL REFERENCES databases ON DELETE CASCADE,
  action text NOT NULL,
  collection text,
  document_id text,
  version int,
  actor text NOT NULL,
  actor_id text,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS recent_events ON audit_logs(database_id, created_at DESC, id DESC);

CREATE TABLE IF NOT EXISTS accounts (
  id text PRIMARY KEY,
  email text UNIQUE NOT NULL,
  plan text NOT NULL DEFAULT 'free',
  customer_id text UNIQUE,
  subscription_id text UNIQUE,
  subscription_status text,
  cancel_at_period_end boolean NOT NULL DEFAULT false,
  checkout_id text,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS login_codes (
  email text PRIMARY KEY,
  digest text NOT NULL,
  attempts int NOT NULL DEFAULT 0,
  issued_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS console_sessions (
  digest text PRIMARY KEY,
  account_id text NOT NULL REFERENCES accounts ON DELETE CASCADE,
  expires_at timestamptz NOT NULL
);
CREATE TABLE IF NOT EXISTS api_usage (
  owner text,
  month date,
  operations int NOT NULL DEFAULT 0,
  PRIMARY KEY(owner,month)
);
CREATE INDEX IF NOT EXISTS session_expiration ON console_sessions(expires_at);
CREATE TABLE IF NOT EXISTS billing_events (
  event_id text PRIMARY KEY,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- Only scan existing documents once, during upgrade from the original local prototype.
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema=current_schema()
    AND table_name='databases' AND column_name='live_bytes') THEN
    ALTER TABLE databases ADD COLUMN live_bytes bigint NOT NULL DEFAULT 0;
    UPDATE databases b SET live_bytes=(SELECT COALESCE(sum(octet_length(data::text)),0)
      FROM documents WHERE database_id=b.id AND NOT deleted);
  END IF;
END $$;
CREATE OR REPLACE FUNCTION persio_document_size() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE delta bigint := 0;
BEGIN
  IF TG_OP='UPDATE' AND NOT OLD.deleted THEN delta := -octet_length(OLD.data::text); END IF;
  IF NOT NEW.deleted THEN delta := delta + octet_length(NEW.data::text); END IF;
  UPDATE databases SET live_bytes=live_bytes+delta WHERE id=NEW.database_id;
  RETURN NEW;
END $$;
CREATE OR REPLACE TRIGGER track_live_bytes AFTER INSERT OR UPDATE ON documents
  FOR EACH ROW EXECUTE FUNCTION persio_document_size();

CREATE TABLE IF NOT EXISTS checkout_acceptances (
  checkout_id text PRIMARY KEY,
  account_id text NOT NULL,
  terms_version text NOT NULL,
  plan text NOT NULL,
  accepted_at timestamptz NOT NULL DEFAULT now()
);

-- Only the encrypted endpoint signing secret is persisted. The Stripe API key stays in runtime settings.
CREATE TABLE IF NOT EXISTS stripe_endpoints (
  origin text PRIMARY KEY,
  endpoint_id text NOT NULL,
  sealed_secret text NOT NULL
);
