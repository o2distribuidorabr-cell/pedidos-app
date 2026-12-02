-- add_order_installments.sql
--
-- Parcelamento de um titulo ja emitido/entregue, com valor livre por parcela.
--   * Cada parcela tem valor, vencimento e baixa proprios.
--   * orders.due_date passa a ser o vencimento da proxima parcela em aberto.
--   * orders.is_paid so vira true quando a ULTIMA parcela e paga.
--
-- Rodar UMA vez no editor SQL do Supabase. Idempotente: pode rodar de novo.

BEGIN;

CREATE TABLE IF NOT EXISTS public.order_installments (
  id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id          uuid NOT NULL REFERENCES public.orders(id) ON DELETE CASCADE,
  number            integer NOT NULL,
  amount            numeric(12,2) NOT NULL CHECK (amount > 0),
  due_date          date NOT NULL,
  original_due_date date,
  is_paid           boolean NOT NULL DEFAULT false,
  paid_at           timestamptz,
  paid_amount       numeric(12,2),
  payment_method    text,
  created_at        timestamptz NOT NULL DEFAULT now(),
  UNIQUE (order_id, number)
);

-- Cobrancas PIX geradas para cada parcela (liga o pagamento a parcela certa).
CREATE TABLE IF NOT EXISTS public.order_installment_charges (
  gateway        text NOT NULL,
  payment_id     text NOT NULL,
  installment_id uuid REFERENCES public.order_installments(id) ON DELETE SET NULL,
  order_id       uuid NOT NULL REFERENCES public.orders(id) ON DELETE CASCADE,
  amount         numeric(12,2),
  settled_at     timestamptz,
  created_at     timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (gateway, payment_id)
);

CREATE INDEX IF NOT EXISTS order_installment_charges_inst_idx
  ON public.order_installment_charges (installment_id, created_at DESC);

ALTER TABLE public.order_installments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.order_installment_charges ENABLE ROW LEVEL SECURITY;

-- Le a parcela quem consegue ler o pedido (admin: todos; loja: os dela).
-- Ninguem grava pelo navegador: so o servidor (service_role).
DROP POLICY IF EXISTS order_installments_read ON public.order_installments;
CREATE POLICY order_installments_read ON public.order_installments
  FOR SELECT TO authenticated
  USING (EXISTS (SELECT 1 FROM public.orders o WHERE o.id = order_id));

REVOKE ALL ON public.order_installments, public.order_installment_charges FROM anon, authenticated;
GRANT SELECT ON public.order_installments TO authenticated;
GRANT ALL ON public.order_installments, public.order_installment_charges TO service_role;

-- Cria/refaz o parcelamento. Parcelas ja pagas sao mantidas; as abertas sao
-- trocadas pelas de p_items. p_items = [] cancela (so se nenhuma foi paga).
CREATE OR REPLACE FUNCTION public.set_order_installments(p_order_id uuid, p_items jsonb)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_is_paid boolean;
  v_due     date;
  v_orig    date;
  v_had     boolean;
  v_paid    integer;
  v_last    integer;
BEGIN
  SELECT is_paid, due_date INTO v_is_paid, v_due FROM orders WHERE id = p_order_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Pedido nao encontrado.'; END IF;
  IF v_is_paid IS TRUE THEN RAISE EXCEPTION 'Este pedido ja esta pago.'; END IF;

  -- PIX de parcela gerado ha pouco ainda pode ser pago: nao troca a parcela.
  IF EXISTS (
    SELECT 1 FROM order_installment_charges c
    JOIN order_installments i ON i.id = c.installment_id
    WHERE i.order_id = p_order_id AND NOT i.is_paid
      AND c.created_at > now() - interval '70 minutes'
  ) THEN
    RAISE EXCEPTION 'Um PIX de parcela foi gerado ha pouco. Espere cerca de 1 hora para alterar.';
  END IF;

  SELECT count(*) > 0, count(*) FILTER (WHERE is_paid), min(original_due_date),
         coalesce(max(number) FILTER (WHERE is_paid), 0)
    INTO v_had, v_paid, v_orig, v_last
    FROM order_installments WHERE order_id = p_order_id;
  IF NOT v_had THEN v_orig := v_due; END IF;

  IF jsonb_array_length(p_items) = 0 AND v_paid > 0 THEN
    RAISE EXCEPTION 'Ja existe parcela paga. Nao da para cancelar o parcelamento.';
  END IF;

  DELETE FROM order_installments WHERE order_id = p_order_id AND NOT is_paid;

  INSERT INTO order_installments (order_id, number, amount, due_date, original_due_date)
  SELECT p_order_id,
         v_last + row_number() OVER (ORDER BY (x.item->>'due_date')::date, x.ord),
         (x.item->>'amount')::numeric, (x.item->>'due_date')::date, v_orig
  FROM jsonb_array_elements(p_items) WITH ORDINALITY AS x(item, ord);

  IF jsonb_array_length(p_items) > 0 THEN
    UPDATE orders
       SET due_date = (SELECT min(i.due_date) FROM order_installments i WHERE i.order_id = p_order_id AND NOT i.is_paid)
     WHERE id = p_order_id;
  ELSIF v_had THEN
    UPDATE orders SET due_date = v_orig WHERE id = p_order_id;
  END IF;
END;
$$;

-- Da baixa (ou desfaz) em UMA parcela e atualiza o pedido.
-- Devolve false se nao havia nada a mudar.
CREATE OR REPLACE FUNCTION public.settle_order_installment(
  p_installment_id uuid, p_paid boolean, p_paid_at timestamptz, p_amount numeric, p_method text)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_order_id   uuid;
  v_paid       boolean;
  v_order_paid boolean;
  v_open       integer;
BEGIN
  SELECT order_id INTO v_order_id FROM order_installments WHERE id = p_installment_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Parcela nao encontrada.'; END IF;

  -- trava o pedido primeiro: evita duas baixas ao mesmo tempo
  SELECT is_paid INTO v_order_paid FROM orders WHERE id = v_order_id FOR UPDATE;
  SELECT is_paid INTO v_paid FROM order_installments WHERE id = p_installment_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Parcela nao encontrada.'; END IF;
  IF v_paid = p_paid THEN RETURN false; END IF;

  UPDATE order_installments
     SET is_paid = p_paid,
         paid_at = CASE WHEN p_paid THEN coalesce(p_paid_at, now()) END,
         paid_amount = CASE WHEN p_paid THEN coalesce(p_amount, amount) END,
         payment_method = CASE WHEN p_paid THEN coalesce(p_method, 'PIX') END
   WHERE id = p_installment_id;

  SELECT count(*) INTO v_open FROM order_installments WHERE order_id = v_order_id AND NOT is_paid;

  IF v_open = 0 THEN
    IF v_order_paid IS NOT TRUE THEN
      UPDATE orders o
         SET is_paid = true, paid_at = t.paid_at, paid_amount = t.total,
             payment_method = coalesce(p_method, 'PIX')
        FROM (SELECT max(paid_at) AS paid_at, sum(paid_amount) AS total
                FROM order_installments WHERE order_id = v_order_id) t
       WHERE o.id = v_order_id;
    END IF;
  ELSE
    UPDATE orders
       SET due_date = (SELECT min(i.due_date) FROM order_installments i WHERE i.order_id = v_order_id AND NOT i.is_paid)
     WHERE id = v_order_id;
    -- desfez uma parcela de um pedido que estava quitado
    IF NOT p_paid AND v_order_paid IS TRUE THEN
      UPDATE orders SET is_paid = false, paid_at = NULL, paid_amount = NULL WHERE id = v_order_id;
    END IF;
  END IF;

  RETURN true;
END;
$$;

REVOKE ALL ON FUNCTION public.set_order_installments(uuid, jsonb) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.settle_order_installment(uuid, boolean, timestamptz, numeric, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.set_order_installments(uuid, jsonb) TO service_role;
GRANT EXECUTE ON FUNCTION public.settle_order_installment(uuid, boolean, timestamptz, numeric, text) TO service_role;

COMMIT;

NOTIFY pgrst, 'reload schema';
