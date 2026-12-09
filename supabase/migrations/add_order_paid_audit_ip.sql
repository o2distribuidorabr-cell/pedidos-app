-- add_order_paid_audit_ip.sql
--
-- Histórico de baixa/desfazer de pagamento (order_paid_audit) passa a guardar
-- o IP e o navegador de quem fez:
--   * pela tela com senha: a rota do servidor grava (IP real do cliente via Netlify);
--   * por fora do servidor (navegador direto, editor SQL): o gatilho grava o IP
--     que o Supabase recebeu na requisição (vazio no editor SQL).
--
-- Rodar UMA vez no editor SQL do Supabase, DEPOIS de
-- add_protect_integration_paid_orders.sql. Idempotente: pode rodar de novo.
-- A regra da trava não muda; só o histórico ganha IP.

ALTER TABLE public.order_paid_audit ADD COLUMN IF NOT EXISTS ip text;
ALTER TABLE public.order_paid_audit ADD COLUMN IF NOT EXISTS user_agent text;

CREATE OR REPLACE FUNCTION public.guard_orders_paid_status()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_claims  text := nullif(current_setting('request.jwt.claims', true), '');
  v_headers text := nullif(current_setting('request.headers', true), '');
  v_role    text;
  v_uid     text;
  v_ip      text;
  v_agent   text;
BEGIN
  IF v_claims IS NOT NULL THEN
    v_role := v_claims::jsonb ->> 'role';
    v_uid  := v_claims::jsonb ->> 'sub';
  END IF;

  v_role := coalesce(v_role, nullif(current_setting('request.jwt.claim.role', true), ''), session_user);

  IF v_headers IS NOT NULL THEN
    v_ip := coalesce(
      nullif(v_headers::jsonb ->> 'cf-connecting-ip', ''),
      nullif(trim(split_part(v_headers::jsonb ->> 'x-forwarded-for', ',', 1)), ''),
      nullif(v_headers::jsonb ->> 'x-real-ip', '')
    );
    v_agent := left(v_headers::jsonb ->> 'user-agent', 300);
  END IF;

  -- Trava: pago por integração -> não pago, fora do servidor (regra igual à anterior).
  IF OLD.is_paid IS TRUE
     AND NEW.is_paid IS NOT TRUE
     AND v_role NOT IN ('service_role', 'postgres', 'supabase_admin')
     AND (
       EXISTS (
         SELECT 1
         FROM public.order_payments op
         WHERE op.order_id = OLD.id
           AND upper(coalesce(op.status, '')) IN
               ('RECEIVED', 'CONFIRMED', 'RECEIVED_IN_CASH', 'APPROVED', 'CONCLUIDA', 'PAID')
       )
       OR upper(coalesce(OLD.payment_method, '')) = 'CARTAO'
       OR lower(coalesce(OLD.mp_status, '')) = 'approved'
       OR (OLD.paid_amount IS NOT NULL AND upper(coalesce(OLD.payment_method, '')) <> 'PREPAGO')
     )
  THEN
    RAISE EXCEPTION 'Pedido pago por integracao (Asaas/cartao/PIX). So pode ser desfeito com senha, pela tela do pedido.'
      USING ERRCODE = '42501';
  END IF;

  -- Histórico: qualquer mudança de pagamento que NÃO veio do servidor
  IF (OLD.is_paid IS DISTINCT FROM NEW.is_paid OR OLD.paid_at IS DISTINCT FROM NEW.paid_at)
     AND v_role <> 'service_role'
  THEN
    INSERT INTO public.order_paid_audit
      (order_id, source, actor, old_is_paid, new_is_paid, old_paid_at, new_paid_at, ip, user_agent)
    VALUES
      (OLD.id, v_role, v_uid, OLD.is_paid, NEW.is_paid, OLD.paid_at, NEW.paid_at, v_ip, v_agent);
  END IF;

  RETURN NEW;
END;
$$;
