import { getReferredProduct } from "@chatbotx.io/sdk"

const MAX_ITEM_CODE_LENGTH = 100

/**
 * Wesal: a customer who taps "message business" on a WhatsApp catalog item
 * reaches the agent as their words alone ("how much is this?"), so it had to
 * ask which item they meant. The webhook names the item, and this note passes
 * it on. An item that is not linked to a product here only has its catalog
 * code, which the agent's own instructions can list.
 */
export function getCatalogItemNote(input: {
  contentAttributes: unknown
  language?: string | null
}): string | undefined {
  const referred = getReferredProduct(input.contentAttributes)
  if (!referred) {
    return
  }
  // The code is typed by the shop, or by an API caller: one short line of it.
  const code = referred.catalogReference.retailerId
    .replace(/\s+/g, " ")
    .slice(0, MAX_ITEM_CODE_LENGTH)
  const isArabic = input.language?.toLowerCase().startsWith("ar")
  if (referred.product) {
    return isArabic
      ? `(ملاحظة من النظام: العميل كتب رسالته الأخيرة على صنف من كتالوج الواتساب، ويقصد «${referred.product.name}» ورمزه ${code}. جاوبه عن هذا الصنف، ولا تكتب الرمز للعميل.)`
      : `(System note: the customer's last message is about the WhatsApp catalog item "${referred.product.name}", code ${code}. Answer about this item, and do not write the code to the customer.)`
  }
  return isArabic
    ? `(ملاحظة من النظام: العميل كتب رسالته الأخيرة على صنف من كتالوج الواتساب رمزه ${code}. إذا الرمز مذكور في تعليماتك فهو الصنف المقصود، وإذا مش مذكور اسأله أي صنف يقصد. لا تكتب الرمز للعميل.)`
    : `(System note: the customer's last message is about a WhatsApp catalog item with the code ${code}. If your instructions list this code, that is the item they mean; if not, ask which item they mean. Do not write the code to the customer.)`
}
