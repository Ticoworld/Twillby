BEGIN;

DO $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM auth_accounts legacy
    JOIN users u ON u.id = legacy.user_id
    WHERE legacy.provider_id = 'credential'
      AND legacy.account_id = lower(u.email)
      AND EXISTS (
        SELECT 1
        FROM auth_accounts current_account
        WHERE current_account.provider_id = legacy.provider_id
          AND current_account.account_id = u.id::text
          AND current_account.id <> legacy.id
      )
  ) THEN
    RAISE EXCEPTION 'Legacy credential account ID conflicts with an existing Better Auth credential account';
  END IF;
END $$;

UPDATE auth_accounts legacy
SET account_id = u.id::text
FROM users u
WHERE u.id = legacy.user_id
  AND legacy.provider_id = 'credential'
  AND legacy.account_id = lower(u.email);

COMMIT;
