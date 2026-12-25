import {
  type SendAudioStepSchema,
  type SendCarouselStepSchema,
  type SendImageStepSchema,
  type SendMultipleImagesStepSchema,
  type SendTextStepSchema,
  type SendVideoStepSchema,
  type SendViewCatalogStepSchema,
  type SendWaTemplateMessageStepSchema,
  type StepType,
  stepTypes,
  type WhatsappCallButtonStepSchema,
  type WhatsappFlowStepSchema,
  type WhatsappLocationStepSchema,
  type WhatsappOptionListStepSchema,
} from "@chatbotx.io/flow-config"
import {
  assertManualSendWindowOpen,
  contentTypes,
  getWhatsappCallPermissionRequest,
  isMessageProductEntity,
  isWaBridgeAllMessagesWorkspace,
  isWaBridgeOutOfWindowWorkspace,
  isWhatsappNativeLocationRequest,
  type MessageButtonTemplate,
  type MessageHandlers,
  type MessageProductEntity,
  type OutgoingMessage,
} from "@chatbotx.io/sdk"
import { Audio, Document, Image, Text, Video } from "whatsapp-api-js/messages"
import type {
  ClientMessage,
  ServerErrorResponse,
  ServerSentMessageResponse,
} from "whatsapp-api-js/types"
import { getWhatsappClient } from "../../../client"
import { API_URL, DEFAULT_API_VERSION } from "../../../constants"
import { mapToChannelError } from "../../../lib/error-mapper"
import { logger } from "../../../lib/logger"
import {
  isBsuidRecipient,
  resolveRecipientParams,
} from "../../../lib/recipient"
import {
  isOutOfWindowBridgeSend,
  sendViaWaBridge,
  shouldUseWaBridge,
  tryResendMessageViaWaBridge,
  trySendFlowStepViaWaBridge,
} from "../../../lib/wa-bridge"
import type {
  LocationRequestMessage,
  RawWhatsappMessage,
  WhatsappAuthValue,
} from "../../../schema"
import { clampText, messageLimits, splitPlainText } from "../message-limits"
import { prepareOutboundMedia } from "./outbound-media"
import { convertFlowStepAudio } from "./send-audio"
import { generateOutgoingMessages as convertFlowStepCarousel } from "./send-carousel"
import {
  convertFlowStepImage,
  convertFlowStepMultipleImages,
} from "./send-image"
import {
  convertFlowStepSendProducts,
  toWhatsappProductMessage,
} from "./send-products"
import { convertFlowStepText } from "./send-text"
import { convertFlowStepVideo } from "./send-video"
import { convertFlowStepViewCatalog } from "./send-view-catalog"
import { convertFlowStepWaTemplate } from "./send-wa-template"
import { convertFlowStepWhatsappCallButton } from "./whatsapp-call-button"
import { convertFlowStepWhatsappFlow } from "./whatsapp-flow"
import { convertFlowStepWhatsappLocation } from "./whatsapp-location"
import { convertFlowStepWhatsappOptionList } from "./whatsapp-option-list"

const HTTP_LINK_PATTERN = /https?:\/\/\S+/i

function buildLocationRequestMessage(bodyText: string): LocationRequestMessage {
  return {
    _type: "location_request",
    type: "interactive",
    interactive: {
      type: "location_request_message",
      body: { text: clampText(bodyText, messageLimits.bodyText) },
      action: { name: "send_location" },
    },
  }
}

function* convertMessageToWhatsappMessage(
  message: OutgoingMessage,
  quickReplies?: MessageButtonTemplate[],
): Generator<ClientMessage | RawWhatsappMessage | null> {
  if (isWhatsappNativeLocationRequest(quickReplies)) {
    const bodyText = message.text?.trim()
    if (bodyText) {
      yield buildLocationRequestMessage(bodyText)
    }
    return
  }

  // A permission-request message renders as Meta's call_permission_request
  // interactive with the message text as its body — never as plain text.
  if (
    getWhatsappCallPermissionRequest(message.contentAttributes) &&
    message.text
  ) {
    yield {
      _type: "interactive_call_permission_request",
      type: "interactive",
      interactive: {
        type: "call_permission_request",
        body: { text: message.text },
        action: { name: "call_permission_request" },
      },
    }
    return
  }

  // A product message sent outside a flow (inbox, public API) carries its
  // resolved products on the row; the text is only its preview, so it is never
  // sent on its own.
  if (isMessageProductEntity(message.contentAttributes)) {
    yield toWhatsappProductMessage(message.contentAttributes.payload)
    return
  }

  if (message.contentType === contentTypes.enum.text) {
    if (message.text) {
      for (const chunk of splitPlainText(message.text)) {
        // Wesal: ask WhatsApp for a link preview when the text carries a link,
        // so a channel/group/store link shows its card (image + "View channel").
        yield new Text(chunk, HTTP_LINK_PATTERN.test(chunk))
      }
    }

    for (const attachment of message.attachments || []) {
      switch (attachment.fileType) {
        case "image":
          yield new Image(attachment.url ?? "")
          continue
        case "video":
          yield new Video(attachment.url ?? "")
          continue
        case "audio":
          // Ogg/Opus (what the inbox recorder produces) goes out as a voice
          // note: shown with the play/waveform UI, auto-downloaded, and
          // transcribable by the recipient. Other audio stays a file.
          yield new Audio(
            attachment.url ?? "",
            false,
            isWhatsappVoiceNoteMimeType(attachment.mimeType),
          )
          continue
        default:
          yield new Document(attachment.url ?? "")
          continue
      }
    }
  } else {
    for (const chunk of splitPlainText(message.text ?? "not handled yet")) {
      yield new Text(chunk)
    }
  }
}

/** WhatsApp only plays Ogg with the Opus codec as a voice note. */
export function isWhatsappVoiceNoteMimeType(mimeType?: string | null): boolean {
  const base = (mimeType ?? "").split(";")[0]?.trim().toLowerCase()
  return base === "audio/ogg" || base === "audio/opus"
}

function* convertFlowStepToWhatsappMessage(
  props: Parameters<MessageHandlers<WhatsappAuthValue>["sendFlowStep"]>[0],
): Generator<ClientMessage | RawWhatsappMessage> {
  const {
    data: { step },
  } = props
  switch (step.stepType) {
    case stepTypes.enum.sendText:
      yield* convertFlowStepText(
        props as Parameters<
          MessageHandlers<WhatsappAuthValue, SendTextStepSchema>["sendFlowStep"]
        >[0],
      )
      break
    case stepTypes.enum.sendImage:
      yield* convertFlowStepImage(
        props as Parameters<
          MessageHandlers<
            WhatsappAuthValue,
            SendImageStepSchema
          >["sendFlowStep"]
        >[0],
      )
      break
    case stepTypes.enum.sendVideo:
      yield* convertFlowStepVideo(
        props as Parameters<
          MessageHandlers<
            WhatsappAuthValue,
            SendVideoStepSchema
          >["sendFlowStep"]
        >[0],
      )
      break
    case stepTypes.enum.sendAudio:
      yield* convertFlowStepAudio(
        props as Parameters<
          MessageHandlers<
            WhatsappAuthValue,
            SendAudioStepSchema
          >["sendFlowStep"]
        >[0],
      )
      break
    case stepTypes.enum.sendMultipleImages:
      yield* convertFlowStepMultipleImages(
        props as Parameters<
          MessageHandlers<
            WhatsappAuthValue,
            SendMultipleImagesStepSchema
          >["sendFlowStep"]
        >[0],
      )
      break
    case stepTypes.enum.sendCarousel: {
      const carouselStepProps = props as Parameters<
        MessageHandlers<
          WhatsappAuthValue,
          SendCarouselStepSchema
        >["sendFlowStep"]
      >[0]

      yield* convertFlowStepCarousel({
        flowId: carouselStepProps.data.flowId,
        flowVersionId: carouselStepProps.data.flowVersionId,
        metadata: carouselStepProps.data.metadata,
        quickReplies: carouselStepProps.data.quickReplies,
        contactInboxId: carouselStepProps.data.contact.id,
        payload: {
          cards: carouselStepProps.data.step.cards,
        },
      })
      break
    }
    case stepTypes.enum.sendWaTemplateMessage:
      yield* convertFlowStepWaTemplate(
        props as Parameters<
          MessageHandlers<
            WhatsappAuthValue,
            SendWaTemplateMessageStepSchema
          >["sendFlowStep"]
        >[0],
      )
      break
    case stepTypes.enum.sendViewCatalog:
      yield* convertFlowStepViewCatalog(
        props as Parameters<
          MessageHandlers<
            WhatsappAuthValue,
            SendViewCatalogStepSchema
          >["sendFlowStep"]
        >[0],
      )
      break
    case stepTypes.enum.whatsappOptionList:
      yield* convertFlowStepWhatsappOptionList(
        props as Parameters<
          MessageHandlers<
            WhatsappAuthValue,
            WhatsappOptionListStepSchema
          >["sendFlowStep"]
        >[0],
      )
      break
    case stepTypes.enum.whatsappCallButton:
      yield* convertFlowStepWhatsappCallButton(
        props as Parameters<
          MessageHandlers<
            WhatsappAuthValue,
            WhatsappCallButtonStepSchema
          >["sendFlowStep"]
        >[0],
      )
      break
    case stepTypes.enum.whatsappLocation:
      yield* convertFlowStepWhatsappLocation(
        props as Parameters<
          MessageHandlers<
            WhatsappAuthValue,
            WhatsappLocationStepSchema
          >["sendFlowStep"]
        >[0],
      )
      break
    case stepTypes.enum.whatsappFlow:
      yield* convertFlowStepWhatsappFlow(
        props as Parameters<
          MessageHandlers<
            WhatsappAuthValue,
            WhatsappFlowStepSchema
          >["sendFlowStep"]
        >[0],
      )
      break
    case stepTypes.enum.sendProducts:
      yield* convertFlowStepSendProducts(props)
      break
    default:
      throw new Error(`Unsupported WhatsApp flow step: ${step.stepType}`)
  }
}

/** `whatsapp-api-js` models none of these payloads, so they're posted as-is. */
const isRawWhatsappMessage = (
  message: ClientMessage | RawWhatsappMessage,
): message is RawWhatsappMessage =>
  message._type === "template" ||
  message._type === "interactive_carousel" ||
  message._type === "interactive_voice_call" ||
  message._type === "interactive_call_permission_request" ||
  message._type === "interactive_product" ||
  message._type === "interactive_product_list" ||
  message._type === "interactive_product_carousel" ||
  message._type === "location" ||
  message._type === "location_request"

/**
 * Builds the Cloud API message-body fields (everything after
 * `messaging_product`/`recipient_type`/recipient params). `RawWhatsappMessage`
 * shapes already carry `type`/`<type>` as their own top-level fields, so they
 * spread as-is. A plain `ClientMessage` instance (e.g. `Text`) does not — its
 * own fields ARE the type-specific payload — so it's wrapped as
 * `{ type: msg._type, [msg._type]: msg }`, matching what
 * `whatsapp-api-js`'s lib sender builds internally. This is the shape a
 * BSUID-keyed lib-path send is routed through here instead (D4: the library
 * cannot emit `recipient`).
 */
const toRawMessageBody = (
  message: ClientMessage | RawWhatsappMessage,
): Record<string, unknown> => {
  if (isRawWhatsappMessage(message)) {
    const { _type, ...messageBody } = message
    return messageBody
  }
  return { type: message._type, [message._type]: message }
}

async function postRawMessage(props: {
  client: ReturnType<typeof getWhatsappClient>
  phoneNumberId: string
  recipientParams: ReturnType<typeof resolveRecipientParams>
  message: ClientMessage | RawWhatsappMessage
}): Promise<ServerErrorResponse | ServerSentMessageResponse> {
  const messageBody = toRawMessageBody(props.message)
  logger.debug(
    {
      phoneId: props.phoneNumberId,
      recipientMode: "recipient" in props.recipientParams ? "recipient" : "to",
      messageType: props.message._type,
    },
    "postRawMessage",
  )
  const response = await props.client.$$apiFetch$$(
    `${API_URL}/${DEFAULT_API_VERSION}/${props.phoneNumberId}/messages`,
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        messaging_product: "whatsapp",
        recipient_type: "individual",
        ...props.recipientParams,
        ...messageBody,
      }),
    },
  )

  if (!response.ok) {
    const errorBody = await response.json()
    logger.error(errorBody, `Failed to send ${props.message._type} message`)
    // Pass the HTTP status alongside Meta's raw body so the mapper surfaces the
    // real error code and detail instead of collapsing to an "unknown" (-1).
    throw mapToChannelError({
      httpStatus: response.status,
      errorBody: errorBody as { error?: unknown },
    })
  }

  return await response.json()
}

export const handledFlowStepTypes = [
  stepTypes.enum.sendText,
  stepTypes.enum.sendImage,
  stepTypes.enum.sendMultipleImages,
  stepTypes.enum.sendVideo,
  stepTypes.enum.sendAudio,
  stepTypes.enum.sendCarousel,
  stepTypes.enum.sendViewCatalog,
  stepTypes.enum.sendWaTemplateMessage,
  stepTypes.enum.whatsappOptionList,
  stepTypes.enum.whatsappCallButton,
  stepTypes.enum.whatsappFlow,
  stepTypes.enum.sendProducts,
  stepTypes.enum.whatsappLocation,
] as const satisfies readonly StepType[]

/**
 * Outgoing message entities (`contentAttributes.type`) `sendMessage` renders as
 * more than text. A channel whose policy declares `productMessages` must list
 * `product_message` here, or such a row would go out as plain text.
 */
export const handledOutgoingContentEntities = [
  "product_message",
] as const satisfies readonly MessageProductEntity["type"][]

type SendMessageData = Parameters<
  MessageHandlers<WhatsappAuthValue>["sendMessage"]
>[0]["data"]

function assertWhatsappManualSendWindowOpen(props: {
  contact: SendMessageData["contact"]
  sendFrom: SendMessageData["sendFrom"]
}): void {
  assertManualSendWindowOpen({
    channel: "whatsapp",
    sendFrom: props.sendFrom,
    lastIncomingMessageAt: props.contact.lastIncomingMessageAt,
    code: "whatsapp_messaging_window_closed",
    message:
      "Cannot send a free-form WhatsApp message more than 24 hours after the contact's last message; send a template instead",
  })
}

export const sendMessage: MessageHandlers<WhatsappAuthValue>["sendMessage"] =
  async (props) => {
    const {
      ctx,
      data: { contact, message, quickReplies, sendFrom },
    } = props

    // Wesal: an agent's message the Cloud API cannot carry (24h window closed,
    // or a video over 16MB) goes through the WhatsApp Web bridge instead.
    if (
      !quickReplies?.length &&
      shouldUseWaBridge({ contact, message, sendFrom })
    ) {
      try {
        return await sendViaWaBridge({
          contact,
          message,
          fromPhoneNumber: ctx.auth.metadata?.phoneNumber?.display_phone_number,
        })
      } catch (error) {
        // A workspace that routes every message through the bridge still has
        // the Cloud API: an unlinked number or a spent daily cap falls back
        // to it instead of losing the reply.
        if (!isWaBridgeAllMessagesWorkspace(message.workspaceId)) {
          throw mapToChannelError(error)
        }
        logger.warn(
          { err: error, messageId: message.id },
          "wa-bridge send failed — falling back to the Cloud API",
        )
      }
    }

    // Last-line gate: the window can close while the job waits in the queue.
    assertWhatsappManualSendWindowOpen({ contact, sendFrom })
    const whatsappClient = getWhatsappClient(ctx.auth)
    const messageIds: string[] = []
    let sentCount = 0
    const recipientParams = resolveRecipientParams(contact)
    const isBsuidKeyedRecipient = isBsuidRecipient(recipientParams)

    try {
      for (const whatsappMessage of convertMessageToWhatsappMessage(
        message,
        quickReplies,
      )) {
        if (!whatsappMessage) {
          logger.error(message, "Unable to parse outgoing message")
          continue
        }

        await prepareOutboundMedia(whatsappMessage, ctx)
        logger.debug(
          {
            phoneId: ctx.auth.metadata.phoneNumber.id,
            recipientMode: isBsuidKeyedRecipient ? "recipient" : "to",
            messageType: whatsappMessage._type,
          },
          "sendMessage: dispatching outgoing message",
        )
        // Raw payloads (unmodeled by whatsapp-api-js) must bypass the lib
        // sender for every recipient, not just BSUID-keyed ones — mirrors
        // sendFlowStep below.
        const sendResponse =
          isRawWhatsappMessage(whatsappMessage) || isBsuidKeyedRecipient
            ? await postRawMessage({
                client: whatsappClient,
                phoneNumberId: ctx.auth.metadata.phoneNumber.id,
                recipientParams,
                message: whatsappMessage,
              })
            : await whatsappClient.sendMessage(
                ctx.auth.metadata.phoneNumber.id,
                contact.sourceId,
                whatsappMessage,
              )

        const serverError = sendResponse as ServerErrorResponse

        if (serverError?.error) {
          logger.error(
            serverError.error,
            `Failed to send message of type ${whatsappMessage._type}`,
          )
          throw mapToChannelError(serverError.error)
        }

        sentCount += 1

        const messageId = (sendResponse as ServerSentMessageResponse)
          ?.messages?.[0]?.id
        if (messageId) {
          messageIds.push(messageId)
          logger.info(
            {
              messageId,
              messageType: whatsappMessage._type,
            },
            "Message sent successfully",
          )
          continue
        }

        logger.warn(
          sendResponse,
          `Message of type ${whatsappMessage._type} could not be sent`,
        )
      }
    } catch (error) {
      logger.error(error, "An error occurred while sending the message")
      // Wesal: nothing reached the customer yet — an out-of-window bridge
      // workspace sends it again through WhatsApp Web right away.
      if (sentCount === 0) {
        const resent = await tryResendMessageViaWaBridge({
          contact,
          message,
          fromPhoneNumber: ctx.auth.metadata?.phoneNumber?.display_phone_number,
        })
        if (resent) {
          return resent
        }
      }
      throw mapToChannelError(error)
    }

    // Return the provider message id(s) so the worker can persist messageIds[0]
    // as the Message row's sourceId (coexist echo dedup — see sendFlowStep).
    return {
      messageIds,
      sentCount,
    }
  }

export const sendFlowStep: MessageHandlers<WhatsappAuthValue>["sendFlowStep"] =
  async (props) => {
    const {
      ctx,
      data: { step, contact, sendFrom, quickReplies, workspaceId },
    } = props
    const fromPhoneNumber = ctx.auth.metadata?.phoneNumber?.display_phone_number
    const isTemplateStep =
      step.stepType === stepTypes.enum.sendWaTemplateMessage

    // Wesal: a flow an agent sends by hand after the 24h window closed goes
    // through the WhatsApp Web bridge in an out-of-window bridge workspace.
    if (
      !isTemplateStep &&
      isOutOfWindowBridgeSend({ workspaceId, contact, sendFrom })
    ) {
      const outOfWindow = await trySendFlowStepViaWaBridge({
        workspaceId,
        contact,
        step,
        quickReplies,
        fromPhoneNumber,
        force: true,
      })
      if (outOfWindow) {
        return outOfWindow
      }
    }

    if (!isTemplateStep) {
      assertWhatsappManualSendWindowOpen({ contact, sendFrom })
    }

    // Wesal: workspaces whose Cloud API Meta no longer delivers send rich AI
    // replies and flow messages through the WhatsApp Web bridge first.
    const bridged = await trySendFlowStepViaWaBridge({
      workspaceId,
      contact,
      step,
      quickReplies,
      fromPhoneNumber,
    })
    if (bridged) {
      return bridged
    }
    const whatsappClient = getWhatsappClient(ctx.auth)
    const messageIds: string[] = []
    let sentCount = 0
    const recipientParams = resolveRecipientParams(contact)
    const isBsuidKeyedRecipient = isBsuidRecipient(recipientParams)

    try {
      for (const whatsappMessage of convertFlowStepToWhatsappMessage(props)) {
        if (!whatsappMessage) {
          logger.error(step, "Unable to parse outgoing message")
          continue
        }

        await prepareOutboundMedia(whatsappMessage, ctx)
        let sendResponse: ServerErrorResponse | ServerSentMessageResponse

        if (isRawWhatsappMessage(whatsappMessage) || isBsuidKeyedRecipient) {
          sendResponse = await postRawMessage({
            client: whatsappClient,
            phoneNumberId: ctx.auth.metadata.phoneNumber.id,
            recipientParams,
            message: whatsappMessage,
          })
        } else {
          logger.debug(
            {
              phoneId: ctx.auth.metadata.phoneNumber.id,
              recipientMode: isBsuidKeyedRecipient ? "recipient" : "to",
              messageType: whatsappMessage._type,
            },
            "sendFlowStep: dispatching outgoing message",
          )
          sendResponse = await whatsappClient.sendMessage(
            ctx.auth.metadata.phoneNumber.id,
            contact.sourceId,
            whatsappMessage,
          )
        }
        const serverError = sendResponse as ServerErrorResponse

        if (serverError?.error) {
          throw mapToChannelError(serverError.error)
        }

        sentCount += 1

        const messageId = (sendResponse as ServerSentMessageResponse)
          ?.messages?.[0]?.id
        if (messageId) {
          logger.info(
            {
              messageId,
              messageType: whatsappMessage._type,
            },
            "Message sent successfully",
          )
          messageIds.push(messageId)
        } else {
          logger.warn(
            sendResponse,
            `Message of type ${whatsappMessage._type} could not be sent`,
          )
        }
      }
    } catch (error) {
      logger.error(error, "An error occurred while sending the message")
      // Wesal: nothing reached the customer yet — an out-of-window bridge
      // workspace sends the step again through WhatsApp Web right away.
      if (
        sentCount === 0 &&
        workspaceId &&
        isWaBridgeOutOfWindowWorkspace(workspaceId)
      ) {
        const resent = await trySendFlowStepViaWaBridge({
          workspaceId,
          contact,
          step,
          quickReplies,
          fromPhoneNumber,
          force: true,
        })
        if (resent) {
          return resent
        }
      }
      throw mapToChannelError(error)
    }

    return { messageIds, sentCount }
  }
