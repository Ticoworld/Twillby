-- Additive compatibility guard for older application versions. Applied only
-- under operator-owned table locks after confirming no financial work is pending.
CREATE TABLE IF NOT EXISTS public.financial_account_fences (
 treasury_id uuid PRIMARY KEY,
 fenced boolean NOT NULL,
 reason text NOT NULL,
 changed_at timestamptz NOT NULL DEFAULT now()
);
REVOKE ALL ON public.financial_account_fences FROM PUBLIC;

CREATE OR REPLACE FUNCTION public.financial_record_treasury(relation_name text,item jsonb)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
DECLARE result uuid;
BEGIN
 CASE relation_name
 WHEN 'treasury_accounts' THEN result=(item->>'id')::uuid;
 WHEN 'programmes' THEN result=(item->>'treasury_id')::uuid;
 WHEN 'passes','orders','tasks' THEN
  SELECT treasury_id INTO result FROM public.programmes WHERE id=(item->>'programme_id')::uuid;
 WHEN 'payment_attempts' THEN
  SELECT p.treasury_id INTO result FROM public.orders o JOIN public.programmes p ON p.id=o.programme_id WHERE o.id=(item->>'order_id')::uuid;
 WHEN 'member_rewards' THEN
  SELECT p.treasury_id INTO result FROM public.tasks t JOIN public.programmes p ON p.id=t.programme_id WHERE t.id=(item->>'task_id')::uuid;
 WHEN 'reward_payout_attempts' THEN
  SELECT p.treasury_id INTO result FROM public.member_rewards r JOIN public.tasks t ON t.id=r.task_id JOIN public.programmes p ON p.id=t.programme_id WHERE r.id=(item->>'reward_id')::uuid;
 ELSE RAISE EXCEPTION 'Unsupported financial guard relation';
 END CASE;
 RETURN result;
END;
$$;
REVOKE ALL ON FUNCTION public.financial_record_treasury(text,jsonb) FROM PUBLIC;

CREATE OR REPLACE FUNCTION public.guard_fenced_financial_account()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
DECLARE candidates jsonb[]; item jsonb; account_id uuid;
BEGIN
 IF TG_OP='INSERT' THEN candidates=ARRAY[to_jsonb(NEW)];
 ELSIF TG_OP='DELETE' THEN candidates=ARRAY[to_jsonb(OLD)];
 ELSE candidates=ARRAY[to_jsonb(OLD),to_jsonb(NEW)]; END IF;
 FOREACH item IN ARRAY candidates LOOP
  account_id=public.financial_record_treasury(TG_TABLE_NAME,item);
  IF EXISTS(SELECT 1 FROM public.financial_account_fences WHERE treasury_id=account_id AND fenced) THEN
   RAISE EXCEPTION 'Physical treasury financial writes are fenced' USING ERRCODE='23514';
  END IF;
 END LOOP;
 IF TG_OP='DELETE' THEN RETURN OLD; ELSE RETURN NEW; END IF;
END;
$$;

DO $$
DECLARE relation_name text;
BEGIN
 FOREACH relation_name IN ARRAY ARRAY['treasury_accounts','programmes','passes','orders','payment_attempts','tasks','member_rewards','reward_payout_attempts'] LOOP
  IF to_regclass('public.'||relation_name) IS NOT NULL AND NOT EXISTS(
    SELECT 1 FROM pg_trigger WHERE tgrelid=to_regclass('public.'||relation_name) AND tgname='financial_authority_fence') THEN
   EXECUTE format('CREATE TRIGGER financial_authority_fence BEFORE INSERT OR UPDATE OR DELETE ON public.%I FOR EACH ROW EXECUTE FUNCTION public.guard_fenced_financial_account()',relation_name);
  END IF;
 END LOOP;
END;
$$;
