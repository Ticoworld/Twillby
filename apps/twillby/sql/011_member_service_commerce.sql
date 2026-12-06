BEGIN;
CREATE TABLE member_service_orders (
  id uuid PRIMARY KEY,
  member_id uuid NOT NULL REFERENCES users(id),
  account_id uuid NOT NULL REFERENCES member_payment_accounts(id),
  offering_id uuid NOT NULL REFERENCES offerings(id),
  idempotency_key text NOT NULL CHECK(length(idempotency_key) BETWEEN 1 AND 128),
  amount_shannons bigint NOT NULL CHECK(amount_shannons>0),
  invoice text,
  payment_hash text UNIQUE,
  state text NOT NULL CHECK(state IN ('awaiting_invoice','invoice_bound','pending','delivered','failed')),
  fee_shannons bigint CHECK(fee_shannons>=0),
  provider_reference jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE(member_id,idempotency_key)
);
COMMIT;
