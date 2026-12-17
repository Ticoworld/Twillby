-- An admitted expert's explicit consent that other campaigns may add one published
-- guide at the same price and terms. Withdrawing stops new additions only.
CREATE TABLE commerce_ready_services (
 offer_id uuid PRIMARY KEY REFERENCES commerce_offers,
 host_id uuid NOT NULL REFERENCES users,
 listed_at timestamptz NOT NULL DEFAULT now()
);
