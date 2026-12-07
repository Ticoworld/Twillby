ALTER TABLE provider_commerce_agreements DROP CONSTRAINT provider_commerce_agreements_kind_check;
ALTER TABLE provider_commerce_agreements ADD CHECK(kind IN ('session','review','resource'));
ALTER TABLE provider_commerce_agreements ADD COLUMN resource_id uuid;
CREATE TABLE provider_digital_resources (
 id uuid PRIMARY KEY, host_identity uuid NOT NULL, title text NOT NULL,
 markdown text NOT NULL CHECK(length(markdown) BETWEEN 40 AND 48000),
 digest text NOT NULL,created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE provider_commerce_agreements ADD FOREIGN KEY(resource_id) REFERENCES provider_digital_resources(id);
