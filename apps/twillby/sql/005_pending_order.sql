CREATE UNIQUE INDEX one_pending_order_per_pass ON orders(pass_id) WHERE state IN ('reserved','invoice_bound','dispatching','ambiguous','settled');
