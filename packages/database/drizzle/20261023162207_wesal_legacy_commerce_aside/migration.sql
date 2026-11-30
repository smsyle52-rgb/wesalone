-- Wesal One (not upstream): move the pre-ChatbotX commerce tables aside.
--
-- Wesal One shipped its own orders in July 2026 ("Order", "OrderItem",
-- "Payment", "PaymentWebhookEvent", "Inventory*" and the "orderStatus" /
-- "paymentStatus" / "inventoryMovementReason" enums). Upstream's
-- 20261023162208_ecommerce creates its own "Order", "OrderItem",
-- "orderStatus" and "paymentStatus", so this runs one second before it and
-- moves every Wesal commerce object into the "wesal_legacy" schema. SET SCHEMA
-- carries the rows, indexes, constraints and foreign keys with each table, so
-- nothing is lost and no name is left behind to collide. The rows are copied
-- into upstream's tables afterwards by a one-off script, and the schema is
-- dropped once that is verified.
--
-- It lives in ../drizzle (not ../drizzle-wesal) only because drizzle-wesal
-- runs after this folder, which would be too late. Every statement is guarded,
-- so a database that never had Wesal's commerce tables is unaffected.
CREATE SCHEMA IF NOT EXISTS "wesal_legacy";--> statement-breakpoint
DO $$
DECLARE
  t text;
BEGIN
  -- Only move Wesal's own "Order": it is the one with "checkoutIdempotencyKey".
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'Order'
      AND column_name = 'checkoutIdempotencyKey'
  ) THEN
    RETURN;
  END IF;
  FOREACH t IN ARRAY ARRAY[
    'PaymentWebhookEvent', 'Payment', 'InventoryMovement', 'InventoryStock',
    'InventoryLocation', 'OrderItem', 'Order'
  ] LOOP
    IF to_regclass(format('public.%I', t)) IS NOT NULL THEN
      EXECUTE format('ALTER TABLE public.%I SET SCHEMA "wesal_legacy"', t);
    END IF;
  END LOOP;
  FOREACH t IN ARRAY ARRAY['orderStatus', 'paymentStatus', 'inventoryMovementReason'] LOOP
    IF EXISTS (
      SELECT 1 FROM pg_type ty JOIN pg_namespace n ON n.oid = ty.typnamespace
      WHERE n.nspname = 'public' AND ty.typname = t
    ) THEN
      EXECUTE format('ALTER TYPE public.%I SET SCHEMA "wesal_legacy"', t);
    END IF;
  END LOOP;
END $$;
