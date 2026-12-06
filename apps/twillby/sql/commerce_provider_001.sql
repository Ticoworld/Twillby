-- Independent provider state. Applied by its operator; never the product ledger.
CREATE TABLE provider_commerce_agreements (
 id uuid PRIMARY KEY,kind text NOT NULL CHECK(kind IN ('session','review')),
 host_identity text NOT NULL,member_identity text NOT NULL,room_name text UNIQUE NOT NULL,
 rate_shannons bigint NOT NULL CHECK(rate_shannons>0),unit_seconds integer NOT NULL,
 max_units integer NOT NULL,review_seconds integer NOT NULL,
 authority text NOT NULL,requirements jsonb NOT NULL DEFAULT '[]',
 stopped_at timestamptz,active_milliseconds bigint NOT NULL DEFAULT 0,
 last_observed_at timestamptz,last_connected boolean NOT NULL DEFAULT false,
 notes text NOT NULL DEFAULT '',created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE provider_commerce_units (
 id uuid PRIMARY KEY,agreement_id uuid NOT NULL REFERENCES provider_commerce_agreements,
 sequence integer NOT NULL,amount_shannons bigint NOT NULL,input jsonb NOT NULL,
 payment_hash text NOT NULL UNIQUE,encrypted_preimage text,
 invoice text,invoice_expires_at timestamptz,
 state text NOT NULL DEFAULT 'creating',received_at timestamptz,
 outcome_deadline timestamptz,decision text CHECK(decision IN ('settle','cancel')),
 decision_claimed_at timestamptz,delivery jsonb,delivery_digest text,
 created_at timestamptz NOT NULL DEFAULT now(),UNIQUE(agreement_id,sequence)
);
CREATE TABLE provider_media_events (
 id text PRIMARY KEY,event_type text NOT NULL,room_name text,event_at timestamptz,
 digest text NOT NULL,received_at timestamptz NOT NULL DEFAULT now()
);
