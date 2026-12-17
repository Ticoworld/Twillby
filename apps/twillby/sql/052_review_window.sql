ALTER TABLE commerce_offers DROP CONSTRAINT commerce_offers_review_seconds_check;
ALTER TABLE commerce_offers ADD CONSTRAINT commerce_offers_review_seconds_check CHECK(review_seconds BETWEEN 15 AND 1800);
