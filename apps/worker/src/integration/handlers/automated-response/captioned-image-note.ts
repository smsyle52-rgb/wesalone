import { systemFunctionNames, toolPrefixes } from "@chatbotx.io/ai"

const IMAGE_READER_TOOL = `${toolPrefixes.enum.sys}:${systemFunctionNames.imageReader}`

/**
 * Wesal: an image sent with a caption reaches the agent as the caption alone
 * (attachments are not part of the history), so it praised a competitor's
 * product it never knew was pictured. This note tells it to read the image
 * first. An image with no text and a quoted image have their own prompts, and
 * an agent without the image tool must not be told to use it.
 */
export function getCaptionedImageNote(input: {
  agentTools: string[] | null | undefined
  hasImage: boolean
  isFileOnly: boolean
  hasQuotedImage: boolean
  language?: string | null
}): string | undefined {
  if (
    !(input.hasImage && input.agentTools?.includes(IMAGE_READER_TOOL)) ||
    input.isFileOnly ||
    input.hasQuotedImage
  ) {
    return
  }
  return input.language?.toLowerCase().startsWith("ar")
    ? "(ملاحظة من النظام: رسالة العميل الأخيرة معها صورة مرفقة وصلت فعلًا. افحصها بـ image_reader قبل ما ترد، ورد على كلامه حسب اللي فيها، ولا تقول للعميل إنك فحصتها.)"
    : "(System note: the customer's last message came with an attached image that did arrive. Read it with image_reader before answering, answer according to what it shows, and do not tell the customer you checked it.)"
}
