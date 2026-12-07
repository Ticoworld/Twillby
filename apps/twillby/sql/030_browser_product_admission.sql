BEGIN;
-- The broker cannot manufacture a product-issued member identity proposal.
CREATE TABLE browser_product_admissions (
 id uuid PRIMARY KEY,member_id uuid NOT NULL REFERENCES users,admission jsonb NOT NULL,
 created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TRIGGER browser_product_admission BEFORE UPDATE ON browser_product_admissions FOR EACH ROW EXECUTE FUNCTION freeze_enrollment_binding();
COMMIT;
