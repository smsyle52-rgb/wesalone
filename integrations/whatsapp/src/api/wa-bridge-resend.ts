import {
  isWaBridgeOutOfWindowWorkspace,
  type OutgoingSendResult,
} from "@chatbotx.io/sdk"
import { postToWaBridge } from "../lib/wa-bridge"

const PHONE_DIGITS = /^\d{7,15}$/

/**
 * Wesal: sends a stored outgoing message again through the WhatsApp Web
 * bridge after Meta reported it failed (payment hold, re-engagement, ...).
 * Only out-of-window bridge workspaces opt in. Null when the message cannot
 * cross the bridge; throws when the bridge refuses it.
 */
export const resendFailedMessageViaWaBridge = async (props: {
  workspaceId: string
  to: string
  fromPhoneNumber?: string | null
  text: string
  media: { url: string; mimeType: string; name?: string | null }[]
  logId: string
}): Promise<OutgoingSendResult | null> => {
  if (
    !(
      isWaBridgeOutOfWindowWorkspace(props.workspaceId) &&
      process.env.WA_BRIDGE_URL &&
      process.env.WA_BRIDGE_TOKEN &&
      PHONE_DIGITS.test(props.to)
    )
  ) {
    return null
  }
  if (!(props.text.trim() || props.media.length)) {
    return null
  }
  return await postToWaBridge(props)
}
