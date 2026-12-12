import type { SendAudioStepSchema } from "@chatbotx.io/flow-config"
import type { MessageHandlers } from "@chatbotx.io/sdk"
import { Audio } from "whatsapp-api-js/messages"
import type { WhatsappAuthValue } from "../../../schema"
import { buildWhatsappButtonMessages } from "./shared"

const VOICE_NOTE_URL = /\.(ogg|opus)(?:[?#]|$)/i

/**
 * Wesal: a flow's audio step. An Ogg/Opus file goes out as a voice note (the
 * play/waveform UI); any other audio goes out as an audio file. Any buttons
 * follow in their own message, as for video.
 */
export function* convertFlowStepAudio(
  props: Parameters<
    MessageHandlers<WhatsappAuthValue, SendAudioStepSchema>["sendFlowStep"]
  >[0],
) {
  const {
    data: { step, contact },
  } = props
  yield new Audio(step.url, false, isVoiceNoteUrl(step.url))

  const quickReplies = props.data.quickReplies ?? []
  if (step.buttons.length + quickReplies.length === 0) {
    return
  }
  for (const message of buildWhatsappButtonMessages({
    flowId: props.data.flowId,
    flowVersionId: props.data.flowVersionId,
    buttons: step.buttons,
    quickReplies,
    metadata: props.data.metadata,
    bodyText: "👆",
    contactInboxId: contact.id,
  })) {
    yield message
  }
}

/** WhatsApp only plays Ogg with the Opus codec as a voice note. */
export function isVoiceNoteUrl(url: string): boolean {
  return VOICE_NOTE_URL.test(url)
}
