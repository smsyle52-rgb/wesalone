/**
 * Wesal: the `pricing` object Meta puts on a message status
 * (`statuses[0].pricing`). Under per-message pricing `type` is
 * `free_entry_point` inside a Click-to-WhatsApp / Facebook Page CTA window,
 * `free_customer_service` for a free service message, and `regular` for a
 * billed one.
 */
export type WhatsappStatusPricing = {
  type?: string
  category?: string
  billable?: boolean
}

const readObject = (value: unknown): Record<string, unknown> | undefined =>
  typeof value === "object" && value !== null
    ? (value as Record<string, unknown>)
    : undefined

const readFirst = (value: unknown): Record<string, unknown> | undefined =>
  Array.isArray(value) ? readObject(value[0]) : undefined

/** Returns `undefined` when the status carries no pricing. Never throws. */
export const extractWhatsappStatusPricing = (
  raw: unknown,
): WhatsappStatusPricing | undefined => {
  const value = readObject(
    readFirst(readObject(readFirst(readObject(raw)?.entry))?.changes)?.value,
  )
  const pricing = readObject(readFirst(value?.statuses)?.pricing)
  if (!pricing) {
    return
  }
  return {
    type: typeof pricing.type === "string" ? pricing.type : undefined,
    category:
      typeof pricing.category === "string" ? pricing.category : undefined,
    billable:
      typeof pricing.billable === "boolean" ? pricing.billable : undefined,
  }
}

/** True when Meta reports the status's message as billed. */
export const isBilledWhatsappStatusPricing = (
  pricing: WhatsappStatusPricing | undefined,
): boolean => pricing?.type === "regular" && pricing.billable !== false
