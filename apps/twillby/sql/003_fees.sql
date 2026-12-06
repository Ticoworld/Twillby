ALTER TABLE orders ADD COLUMN max_fee bigint NOT NULL DEFAULT 0 CHECK(max_fee >= 0);
ALTER TABLE orders ADD COLUMN actual_fee bigint CHECK(actual_fee >= 0);
