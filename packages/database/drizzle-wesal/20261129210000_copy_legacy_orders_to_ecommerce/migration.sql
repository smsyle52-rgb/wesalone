-- Copy Wesal One's July orders into upstream ChatbotX's store tables.
--
-- 20261023162207_wesal_legacy_commerce_aside moved Wesal's own "Order" and
-- "OrderItem" (39 orders in production, recorded by the AI agent's
-- create_order tool) into the "wesal_legacy" schema so upstream's ecommerce
-- migration could create its own. This copies them across so merchants keep
-- seeing them in the new Orders page, under the same short numbers the
-- customers were given. Ids are reused, so a second run inserts nothing.
-- The legacy schema stays until the copy is verified; it is dropped by hand.
--
-- Status mapping (legacy -> upstream):
--   draft, pending_payment -> pending      confirmed, paid -> accepted
--   cancelled, expired     -> cancelled    (paid also sets paymentStatus=paid)
DO $$
BEGIN
  IF to_regclass('wesal_legacy."Order"') IS NULL THEN
    RETURN;
  END IF;

  INSERT INTO "Order" (
    "id", "createdAt", "updatedAt", "workspaceId", "number", "contactId",
    "source", "status", "paymentMethod", "paymentStatus", "currency",
    "subtotal", "discountTotal", "shippingTotal", "serviceFeeTotal",
    "taxTotal", "total", "customerName", "customerPhone",
    "acceptedAt", "cancelledAt", "cancelReason", "paidAt"
  )
  SELECT
    o."id",
    o."createdAt",
    o."updatedAt",
    o."workspaceId",
    COALESCE(
      o."orderNumber",
      4999 + row_number() OVER (PARTITION BY o."workspaceId" ORDER BY o."id")
    ),
    o."contactId",
    'api'::"orderSource",
    (CASE o."status"::text
      WHEN 'draft' THEN 'pending'
      WHEN 'pending_payment' THEN 'pending'
      WHEN 'confirmed' THEN 'accepted'
      WHEN 'paid' THEN 'accepted'
      ELSE 'cancelled'
    END)::"orderStatus",
    'cod'::"paymentMethod",
    (CASE WHEN o."status"::text = 'paid' THEN 'paid' ELSE 'unpaid' END)::"paymentStatus",
    o."currency",
    o."subtotal",
    o."discountTotal",
    0,
    0,
    o."taxTotal",
    o."total",
    NULLIF(trim(concat_ws(' ', c."firstName", c."lastName")), ''),
    c."phoneNumber",
    CASE WHEN o."status"::text IN ('confirmed', 'paid') THEN o."updatedAt" END,
    CASE WHEN o."status"::text IN ('cancelled', 'expired') THEN o."updatedAt" END,
    CASE WHEN o."status"::text = 'expired' THEN 'expired' END,
    CASE WHEN o."status"::text = 'paid' THEN o."updatedAt" END
  FROM wesal_legacy."Order" o
  LEFT JOIN "Contact" c ON c."id" = o."contactId"
  ON CONFLICT ("id") DO NOTHING;

  INSERT INTO "OrderItem" (
    "id", "createdAt", "updatedAt", "orderId", "workspaceId", "productId",
    "name", "sku", "unitPrice", "quantity", "stockTaken", "discountPercent",
    "taxPercent", "discountTotal", "taxTotal", "lineTotal"
  )
  SELECT
    i."id",
    i."createdAt",
    i."updatedAt",
    i."orderId",
    i."workspaceId",
    p."id",
    COALESCE(p."name", 'Product'),
    p."sku",
    i."unitPrice",
    i."quantity",
    0,
    0,
    0,
    0,
    i."unitTax" * i."quantity",
    i."lineTotal"
  FROM wesal_legacy."OrderItem" i
  JOIN "Order" o ON o."id" = i."orderId"
  LEFT JOIN "Product" p ON p."id" = i."productId"
  ON CONFLICT ("id") DO NOTHING;

  -- The next order each store places continues after the copied numbers.
  INSERT INTO "EcommerceOrderCounter" ("workspaceId", "lastNumber")
  SELECT "workspaceId", max("number") FROM "Order" GROUP BY "workspaceId"
  ON CONFLICT ("workspaceId") DO UPDATE
    SET "lastNumber" = GREATEST(
      "EcommerceOrderCounter"."lastNumber",
      EXCLUDED."lastNumber"
    );
END $$;
