import {
  AI_MESSAGE_HISTORY_LOOKBACK_MS,
  MAX_CONVERSATION_HISTORY,
  systemFunctionNames,
} from "@chatbotx.io/ai"
import { aiContextService } from "@chatbotx.io/ai/server"
import { automatedResponseService } from "@chatbotx.io/automated-response"
import {
  aiAgentService,
  getContactInputAttachments,
  userQuotaService,
  workspaceService,
} from "@chatbotx.io/business"
import { isMessageStorageError } from "@chatbotx.io/database/errors"
import {
  aiAgentProviderModels,
  aiMessageRoles,
  defaultReplyFrequencies,
} from "@chatbotx.io/database/partials"
import {
  createMessageRepository,
  findConversationAIContextState,
  getSafeSinceTime,
} from "@chatbotx.io/database/repositories"
import { emit } from "@chatbotx.io/event-bus"
import {
  DOCX_MIME_TYPES,
  getAiVoiceReplyConfig,
  getMessageTextForAI,
  IMAGE_MIME_TYPES,
  PDF_MIME_TYPES,
} from "@chatbotx.io/sdk"
import type { AIJobProcessAutomatedResponse } from "@chatbotx.io/worker-config"
import type { ModelMessage } from "ai"
import { normalizeError } from "universal-error-normalizer"
import { sendTypingToChannel } from "../../../chat/handlers/send-message"
import { createOwnKeyModel } from "../../../lib/ai/reply-model"
import { detectConversationAndContactInbox } from "../../../lib/db"
import { isBotMessageQuotaReached } from "../../../lib/is-bot-message-quota-reached"
import { logger } from "../../../lib/logger"
import { TRIGGER_MESSAGE_LOOKBACK_MS } from "../shared/trigger-message"
import {
  isNoAdStopWorkspace,
  willHoldNoAdAutomatedSend,
} from "../wa-paid-conversation-stop"
import {
  isSupportedAudioAttachment,
  transcribeAudioAttachments,
} from "./audio-transcription"
import {
  getCaptionedImageNote,
  getRecentImageNote,
  hasImageReaderTool,
} from "./captioned-image-note"
import { getCatalogItemNote } from "./catalog-item-note"
import { triggerDefaultReplyFlow } from "./default-reply"
import { hearEarlierVoiceNotes } from "./earlier-voice-notes"
import {
  runGlobalRouter,
  shouldStopAfterAutomatedResponse,
  shouldStopAutomatedResponseAfterGlobalRouter,
} from "./global-router"
import { replyWithMatchingProducts } from "./product-search"
import { runAgentReply } from "./run-agent-reply"
import { isAgentAllowedForContact } from "./test-contacts"
import { findUnansweredImageMessageId } from "./unanswered-image"

/**
 * Labels the WhatsApp integration stores for inbound types it has no parser
 * for. These two are events about a conversation, not messages in it, so the
 * agent has nothing to answer. Matched on the stored text because that is what
 * reaches this handler — the message type itself is not carried through.
 */
const CONVERSATION_EVENT_LABELS = new Set([
  "Received reaction",
  "Received revoke",
])

const SUPPORTED_DOCUMENT_MIME_TYPES = new Set<string>([
  ...PDF_MIME_TYPES,
  ...DOCX_MIME_TYPES,
])
const SUPPORTED_IMAGE_MIME_TYPES = new Set<string>(IMAGE_MIME_TYPES)

function normalizeMimeType(value: string): string {
  return value.toLowerCase().split(";")[0]?.trim() ?? ""
}

function isSupportedDocumentMimeType(mimeType: string): boolean {
  return SUPPORTED_DOCUMENT_MIME_TYPES.has(normalizeMimeType(mimeType))
}

function isSupportedImageMimeType(mimeType: string): boolean {
  return SUPPORTED_IMAGE_MIME_TYPES.has(normalizeMimeType(mimeType))
}

/**
 * Wesal: the id of the message a customer's WhatsApp reply quotes, when that
 * message carries an image (a product photo the shop sent). The agent cannot
 * see a quote otherwise and answered about the wrong product. Best effort:
 * any failure means "no quoted image".
 */
async function resolveQuotedImageMessageId(input: {
  repo: Awaited<ReturnType<typeof createMessageRepository>>
  contentAttributes: unknown
  conversationId: string
  workspaceId: string
  sinceTime: Date
}): Promise<string | undefined> {
  const quotedSourceId =
    input.contentAttributes && typeof input.contentAttributes === "object"
      ? (input.contentAttributes as { quotedSourceId?: unknown }).quotedSourceId
      : undefined
  if (typeof quotedSourceId !== "string" || !quotedSourceId) {
    return
  }
  try {
    const quoted = await input.repo.findBySourceId(
      quotedSourceId,
      input.conversationId,
      input.workspaceId,
      input.sinceTime,
    )
    if (!quoted) {
      return
    }
    const withAttachments = await input.repo.findTriggerMessage({
      id: quoted.id,
      conversationId: input.conversationId,
      workspaceId: input.workspaceId,
      sinceTime: input.sinceTime,
    })
    const hasImage = (withAttachments?.attachments ?? []).some(
      (attachment) =>
        attachment.fileType === "image" ||
        isSupportedImageMimeType(attachment.mimeType),
    )
    return hasImage ? quoted.id : undefined
  } catch (err) {
    logger.warn(
      { err, conversationId: input.conversationId },
      "[automated-response] could not read the quoted message",
    )
    return
  }
}

/**
 * Wesal: workspaces that keep automatic replies whatever their owner's plan —
 * the platform's own workspace (Wesal One), plus any listed in
 * `AUTO_REPLY_PLAN_EXEMPT_WORKSPACE_IDS` (comma-separated).
 */
const PLAN_EXEMPT_WORKSPACE_IDS = ["11617037325598720"]

const isPlanExemptWorkspace = (workspaceId: string): boolean =>
  PLAN_EXEMPT_WORKSPACE_IDS.includes(workspaceId) ||
  (process.env.AUTO_REPLY_PLAN_EXEMPT_WORKSPACE_IDS ?? "")
    .split(",")
    .map((id) => id.trim())
    .includes(workspaceId)

/** The owner's plan has ended (not a MAC cap): automatic replies stop. */
async function isOwnerPlanEnded(workspace: {
  id: string
  ownerId?: string | null
}) {
  const { ownerId } = workspace
  if (!ownerId || isPlanExemptWorkspace(String(workspace.id))) {
    return false
  }
  try {
    const access = await userQuotaService.getAccessState(ownerId)
    return access.blocked && access.reason === "status"
  } catch (error) {
    // Never silence a paying workspace because the quota read failed.
    logger.warn(
      { err: normalizeError(error), ownerId },
      "[automated-response] owner plan check failed; replying as usual",
    )
    return false
  }
}

export async function processAutomatedResponse(
  props: AIJobProcessAutomatedResponse["data"],
) {
  const { conversationId, contactInboxId, messageId } = props
  const { conversation, contactInbox } =
    await detectConversationAndContactInbox({
      conversationId,
      contactInboxId,
    })

  const workspace = await workspaceService.findById({
    id: conversation.workspaceId,
  })
  if (!workspaceService.isActiveNow(workspace)) {
    return
  }
  // Wesal: a workspace whose owner's plan has ended (expired / past due) gets
  // no automatic replies — no Keywords, product search, AI agent or default
  // reply. The inbox keeps working; replies resume once the plan is renewed.
  if (await isOwnerPlanEnded(workspace)) {
    logger.info(
      { conversationId, workspaceId: conversation.workspaceId },
      "[automated-response] owner plan ended; automatic replies are off",
    )
    return
  }
  // Smart Delay can leave this job waiting while an agent takes over or an
  // admin disables the bot. Re-check the freshly loaded conversation before
  // any automation can create a reply, Flow job, or handoff side effect.
  if (!conversation.botEnabled) {
    return
  }
  // Robustness against a stale/unmigrated row: fall back to `allTime`
  // (today's behavior) rather than throwing on an unexpected column value.
  const defaultReplyFrequency =
    defaultReplyFrequencies.safeParse(workspace.defaultReplyFrequency).data ??
    defaultReplyFrequencies.enum.allTime

  const repo = await createMessageRepository()
  const triggerMessage = await repo.findTriggerMessage({
    id: messageId,
    conversationId: conversation.id,
    workspaceId: conversation.workspaceId,
    sinceTime:
      getSafeSinceTime(
        contactInbox.lastMessageAt ?? contactInbox.createdAt,
        TRIGGER_MESSAGE_LOOKBACK_MS,
      ) ?? new Date(0),
  })
  if (!triggerMessage) {
    logger.warn(
      {
        contactInboxId: contactInbox.id,
        conversationId: conversation.id,
        messageId,
        workspaceId: conversation.workspaceId,
      },
      "Automated response trigger message was not found",
    )
  }
  // WhatsApp sends `reaction` (an emoji placed on an earlier message) and
  // `revoke` (the sender deleting one) through the same inbound path as real
  // messages. Neither has a parser upstream, so both land as the literal label
  // "Received reaction" / "Received revoke" — and waking the agent for those
  // makes it answer an emoji, and spends points doing it. Measured over one
  // week on production: 18 such rows across two live workspaces.
  //
  // The check lives here rather than in the WhatsApp integration because that
  // file is byte-identical to upstream ChatbotX and carries an upstream test
  // asserting the label; this handler already diverges, so the fix costs no
  // extra merge surface.
  if (
    triggerMessage?.senderType === "contact" &&
    CONVERSATION_EVENT_LABELS.has(triggerMessage.text ?? "")
  ) {
    logger.info(
      {
        conversationId: conversation.id,
        workspaceId: conversation.workspaceId,
        label: triggerMessage.text,
      },
      "[automated-response] skipped a conversation event, not a message",
    )
    return
  }

  const triggerAttachments = triggerMessage
    ? getContactInputAttachments(triggerMessage)
    : []
  const isFileOnlyTrigger =
    triggerMessage?.senderType === "contact" &&
    !triggerMessage.text &&
    triggerAttachments.length > 0
  const hasTriggerImage = triggerAttachments.some(
    (attachment) =>
      isSupportedImageMimeType(attachment.mimeType) ||
      attachment.fileType === "image" ||
      attachment.fileType === "gif",
  )
  const hasTriggerDocument = triggerAttachments.some((attachment) =>
    isSupportedDocumentMimeType(attachment.mimeType),
  )
  const hasTriggerAudio = triggerAttachments.some(isSupportedAudioAttachment)
  const quotedImageMessageId =
    triggerMessage?.senderType === "contact"
      ? await resolveQuotedImageMessageId({
          repo,
          contentAttributes: triggerMessage.contentAttributes,
          conversationId: conversation.id,
          workspaceId: conversation.workspaceId,
          sinceTime:
            getSafeSinceTime(new Date(), TRIGGER_MESSAGE_LOOKBACK_MS) ??
            new Date(0),
        })
      : undefined

  const automatedResponseResult = await automatedResponseService.process({
    conversation,
    contactInbox,
    triggerMessageId: messageId,
  })
  if (shouldStopAfterAutomatedResponse(automatedResponseResult)) {
    return
  }

  // "Search Products": a message naming products is answered with them,
  // after Keywords and before the global router / AI agent / default reply.
  // Only once Keywords actually read this message and matched nothing — an
  // empty debounce queue means another job took the message, possibly to a
  // Keyword, and a product reply would then be a second answer.
  if (
    automatedResponseResult.status === "noMatch" &&
    triggerMessage?.senderType === "contact" &&
    triggerMessage.text &&
    messageId &&
    (await replyWithMatchingProducts({
      conversation,
      contactInbox,
      messageId,
      text: triggerMessage.text,
    }))
  ) {
    return
  }

  // Keywords did not answer (the early return above). An empty debounce queue
  // is not proof that the worker's trigger is invalid.
  if (triggerMessage) {
    const globalRouterResult = await runGlobalRouter({
      contactId: contactInbox.contactId,
      contactInboxId: contactInbox.id,
      conversationId: conversation.id,
      messageCreatedAt: triggerMessage.createdAt,
      messageId,
      senderType: triggerMessage.senderType,
      text: triggerMessage.text,
      workspaceId: conversation.workspaceId,
      contactInbox,
      conversation,
      defaultReplyFrequency,
      workspace,
    })
    if (shouldStopAutomatedResponseAfterGlobalRouter(globalRouterResult)) {
      return
    }
    if (globalRouterResult === "retryableFailure") {
      const error = new Error("Global Router dispatch failed before completion")
      logger.error(
        {
          err: normalizeError(error),
          conversationId: conversation.id,
          messageId,
          workspaceId: conversation.workspaceId,
        },
        "Global Router dispatch is retryable",
      )
      throw error
    }
  }

  try {
    const aiAgent = await aiAgentService.findDefault(conversation.workspaceId)
    if (
      aiAgent &&
      !isAgentAllowedForContact(conversation.workspaceId, contactInbox.sourceId)
    ) {
      logger.info(
        {
          conversationId: conversation.id,
          workspaceId: conversation.workspaceId,
        },
        "[automated-response] agent in test mode — contact not on the test list",
      )
      return
    }

    if (!aiAgent) {
      const defaultReplyResult = await triggerDefaultReplyFlow({
        workspaceId: conversation.workspaceId,
        defaultReplyFlowId: workspace.defaultReply,
        defaultReplyFrequency,
        conversation,
        contactInbox,
        triggerMessageId: messageId,
        triggerMessageCreatedAt: triggerMessage?.createdAt,
        trackingContext: messageId
          ? {
              aiProvider: "none",
              conversationId: conversation.id,
              messageId,
              responseType: "flow",
              startTime: Date.now(),
              triggerType: "bot_response_default_reply_flow_no_ai_agent",
              workspaceId: conversation.workspaceId,
            }
          : undefined,
      })
      if (defaultReplyResult !== "triggered" && messageId) {
        await emit("analytics:dashboard", {
          eventType: "message:bot_received",
          workspaceId: conversation.workspaceId,
          conversationId: conversation.id,
          channel: contactInbox.channel,
          inboxId: contactInbox.inboxId,
          messageId,
          occurredAt: new Date(),
          hasResponse: false,
          responseType: "none",
          routeType: "fallback",
          result: "fallback",
          aiProvider: "none",
          metadata: {
            latency: 0,
            fallbackReason: "no_ai_agent",
            triggerContext: {
              triggerSource: "worker",
              triggerHandler: "triggerAutomatedResponse",
              triggerType: "bot_response_fallback_no_ai_agent",
            },
          },
        })
      }
      // The loudest silence on the platform. `findDefault` matches only an
      // agent with `isDefault`, with no fallback, so a workspace that built an
      // agent but never marked it default drops every inbound message here —
      // and, because this sits 130 lines above `transcribeAudioAttachments`,
      // its voice notes are never even transcribed. Measured on 8 Sep 2026:
      // one workspace had swallowed 19,825 customer messages over nine days
      // with not one line at any level to show for it, and four workspaces
      // were in this state at once. Upstream returns silently here too; the
      // difference is that Wesal One runs the platform for merchants who are
      // not watching their own agent.
      logger.warn(
        {
          conversationId: conversation.id,
          defaultReplyResult,
          hasDefaultReplyFlow: Boolean(workspace.defaultReply),
          messageId,
          workspaceId: conversation.workspaceId,
        },
        defaultReplyResult === "triggered"
          ? "[automated-response] no default AI agent — answered with the default reply flow"
          : "[automated-response] no default AI agent and no default reply flow — the message goes unanswered",
      )
      return
    }

    const aiAgentModels = aiAgentProviderModels.parse(aiAgent.models)
    const aiContext = await aiContextService.getOrInitContext({
      workspaceId: conversation.workspaceId,
      conversationId: conversation.id,
      preferredModels: aiAgentModels,
      firstSummaryModel: await createOwnKeyModel(conversation.workspaceId),
    })
    const markerMessageId =
      aiContext?.markerMessageId ??
      (
        await findConversationAIContextState({
          conversationId: conversation.id,
          workspaceId: conversation.workspaceId,
        })
      )?.aiContextLastMessageId ??
      null

    let messages: ModelMessage[] = []
    let summary = ""
    let rememberedMessageIds = new Set<string | undefined>()

    if (aiContext) {
      const contextSinceTime =
        getSafeSinceTime(
          contactInbox.lastMessageAt ?? contactInbox.createdAt,
          AI_MESSAGE_HISTORY_LOOKBACK_MS,
        ) ?? new Date(0)
      const newDbMessages = await repo.findAIContextMessages({
        conversationId: conversation.id,
        limit: MAX_CONVERSATION_HISTORY,
        markerMessageId,
        sinceTime: contextSinceTime,
        workspaceId: conversation.workspaceId,
      })

      const newMessages = newDbMessages.flatMap((msg) => {
        const text = getMessageTextForAI(msg)
        if (!text) {
          return []
        }
        let role: "user" | "assistant" | null = null
        if (msg.senderType === "contact") {
          role = "user"
        } else if (msg.senderType === "user" || msg.senderType === "bot") {
          role = "assistant"
        }
        if (!role) {
          return []
        }
        return [
          {
            message: { role, content: text } as ModelMessage,
            messageId: msg.id,
            createdAt: msg.createdAt.getTime(),
          },
        ]
      })

      const refreshedContext =
        newMessages.length > 0
          ? await aiContextService.appendHistory({
              conversationId: conversation.id,
              newMessages,
            })
          : aiContext

      if (refreshedContext) {
        messages = aiContextService.mapContextToModelMessages(
          refreshedContext.history,
        )
        summary = refreshedContext.summary
        rememberedMessageIds = new Set(
          refreshedContext.history.map((entry) => entry.messageId),
        )
      }
    }

    if (messages.length === 0) {
      const dbMessages = await repo.findAIContextMessages({
        conversationId: conversation.id,
        limit: 100,
        markerMessageId,
        sinceTime:
          getSafeSinceTime(
            contactInbox.lastMessageAt ?? contactInbox.createdAt,
            AI_MESSAGE_HISTORY_LOOKBACK_MS,
          ) ?? new Date(0),
        workspaceId: conversation.workspaceId,
      })
      const aiHistory = aiContextService.mapDbMessagesToContext(dbMessages)
      messages = aiContextService.mapContextToModelMessages(aiHistory)
    }

    const [earlierVoiceNotes, audioTranscripts] = await Promise.all([
      triggerMessage?.senderType === "contact"
        ? hearEarlierVoiceNotes({
            conversationId: conversation.id,
            rememberedMessageIds,
            trigger: triggerMessage,
            workspaceId: conversation.workspaceId,
          })
        : [],
      hasTriggerAudio
        ? transcribeAudioAttachments({
            attachments: triggerAttachments,
            conversationId: conversation.id,
            workspaceId: conversation.workspaceId,
          })
        : [],
    ])

    // Wesal: a voice note that was understood is a message like a written one.
    // Taken for a bare file it left the agent without a single tool: in seven
    // days of December 2026 it answered 1,700 voice notes with no knowledge
    // base, no product search and no way to hand over to staff.
    const isUnreadFileTrigger =
      isFileOnlyTrigger && audioTranscripts.length === 0

    for (const { transcript } of earlierVoiceNotes) {
      messages.push({
        role: aiMessageRoles.enum.user,
        content: `Transcription of a voice message I sent just before my last message. Answer both together:\n${transcript}`,
      })
    }

    for (const transcript of audioTranscripts) {
      messages.push({
        role: aiMessageRoles.enum.user,
        content: `Transcription of the attached voice message:\n${transcript}`,
      })
    }

    // Wesal: a voice note has no text, so without this the agent's memory
    // never holds what the customer said by voice and it asks again (crop,
    // governorate…) on the next turn. Keep the transcript as the customer's
    // message, keyed by the voice note so it is stored once.
    const heardVoiceNotes = [...earlierVoiceNotes]
    if (audioTranscripts.length > 0 && messageId) {
      heardVoiceNotes.push({
        createdAt: triggerMessage?.createdAt ?? new Date(),
        messageId,
        transcript: audioTranscripts.join("\n"),
      })
    }
    if (heardVoiceNotes.length > 0) {
      try {
        await aiContextService.appendHistory({
          conversationId: conversation.id,
          newMessages: heardVoiceNotes.map((voiceNote) => ({
            message: {
              role: aiMessageRoles.enum.user,
              content: `(رسالة صوتية من العميل) ${voiceNote.transcript}`,
            } as ModelMessage,
            messageId: voiceNote.messageId,
            createdAt: voiceNote.createdAt.getTime(),
          })),
        })
      } catch (err) {
        logger.warn(
          { err, conversationId: conversation.id, messageId },
          "[automated-response] could not keep the voice-note transcript in the agent's memory",
        )
      }
    }

    // Wesal: a voice note is answered with a voice note in voice-reply
    // workspaces, once the voice note could be understood.
    const voiceReplyConfig = getAiVoiceReplyConfig(
      conversation.workspaceId,
      process.env.AI_VOICE_REPLY_ELEVENLABS_VOICES,
    )
    const voiceReply =
      voiceReplyConfig && audioTranscripts.length > 0
        ? voiceReplyConfig
        : undefined
    // Wesal: in mixed workspaces a written message may get a voice note too;
    // the agent decides reply by reply.
    const voiceChoice =
      voiceReplyConfig?.mixed && !voiceReply ? voiceReplyConfig : undefined
    if (isFileOnlyTrigger) {
      messages.push({
        role: aiMessageRoles.enum.user,
        content: getFileOnlyPrompt({
          hasAudio: hasTriggerAudio,
          hasDocument: hasTriggerDocument,
          hasImage: hasTriggerImage,
          audioTranscribed: audioTranscripts.length > 0,
          language: workspace.language,
        }),
      })
    }

    // Wesal: the customer's message quotes an image (e.g. a product photo
    // they reply to): tell the agent to read that image before answering.
    if (quotedImageMessageId && !isUnreadFileTrigger) {
      messages.push({
        role: aiMessageRoles.enum.user,
        content: workspace.language?.toLowerCase().startsWith("ar")
          ? "(ملاحظة من النظام: رسالة العميل الأخيرة رد على صورة سابقة في المحادثة. افحص الصورة المقتبسة بـ image_reader قبل ما ترد، ولا تقول للعميل إنك فحصتها.)"
          : "(System note: the customer's last message replies to an earlier image in this conversation. Read the quoted image with image_reader before answering, and do not tell the customer you checked it.)",
      })
    }

    // Wesal: the customer wrote from an item of the shop's WhatsApp catalog:
    // tell the agent which one.
    const catalogItemNote =
      triggerMessage?.senderType === "contact"
        ? getCatalogItemNote({
            contentAttributes: triggerMessage.contentAttributes,
            language: workspace.language,
          })
        : undefined
    if (catalogItemNote) {
      messages.push({
        role: aiMessageRoles.enum.user,
        content: catalogItemNote,
      })
    }

    const captionedImageNote = getCaptionedImageNote({
      agentTools: aiAgent.tools,
      hasImage: hasTriggerImage,
      isFileOnly: isUnreadFileTrigger,
      hasQuotedImage: Boolean(quotedImageMessageId),
      language: workspace.language,
    })
    if (captionedImageNote) {
      messages.push({
        role: aiMessageRoles.enum.user,
        content: captionedImageNote,
      })
    }

    // The customer's words and nothing else, written or spoken.
    const isWordsAlone = triggerMessage?.text
      ? triggerAttachments.length === 0
      : audioTranscripts.length > 0 && !(hasTriggerImage || hasTriggerDocument)
    const recentImageMessageId =
      triggerMessage?.senderType === "contact" &&
      isWordsAlone &&
      !quotedImageMessageId &&
      hasImageReaderTool(aiAgent.tools)
        ? await findUnansweredImageMessageId({
            repo,
            conversationId: conversation.id,
            triggerCreatedAt: triggerMessage.createdAt,
            workspaceId: conversation.workspaceId,
          })
        : undefined
    if (recentImageMessageId) {
      messages.push({
        role: aiMessageRoles.enum.user,
        content: getRecentImageNote(workspace.language),
      })
    }

    const sendTyping = () =>
      sendTypingToChannel({
        conversation,
        contactInbox,
        typing: true,
        seconds: 5,
      }).catch((err) => {
        logger.debug(
          { err, conversationId: conversation.id },
          "[automated-response] typing indicator failed",
        )
      })

    // Wesal: on WhatsApp the typing indicator marks the customer's message
    // read (blue ticks) and shows "typing…". In a no-ad-stop workspace only,
    // skip it when the reply will be dropped later — bot quota spent, or a
    // no-ad / paid stop holds the automated send — so the customer never
    // sees "typing" with no reply. Every other workspace keeps typing as is.
    const replyWillBeDropped =
      isNoAdStopWorkspace(conversation.workspaceId) &&
      ((await willHoldNoAdAutomatedSend({
        workspaceId: conversation.workspaceId,
        contactInbox,
        conversation,
      })) ||
        (await isBotMessageQuotaReached(conversation.workspaceId)))
    if (!replyWillBeDropped) {
      sendTyping()
    }
    const typingIntervalId = replyWillBeDropped
      ? undefined
      : setInterval(sendTyping, 4000)

    const startTime = Date.now()
    let aiResult: Awaited<ReturnType<typeof runAgentReply>>
    try {
      aiResult = await runAgentReply({
        conversation,
        contactInbox,
        channel: contactInbox.channel,
        messages,
        aiAgent,
        triggerMessageId: messageId,
        triggerMessageCreatedAt: triggerMessage?.createdAt,
        imageMessageId: quotedImageMessageId ?? recentImageMessageId,
        hasImageToRead: Boolean(
          captionedImageNote || quotedImageMessageId || recentImageMessageId,
        ),
        fileOnlyTrigger: isUnreadFileTrigger,
        allowedSystemFunctionIds: isUnreadFileTrigger
          ? getFileOnlySystemFunctionIds({
              hasDocument: hasTriggerDocument,
              hasImage: hasTriggerImage,
            })
          : undefined,
        summary,
        defaultReplyFlowId: workspace.defaultReply,
        workspaceLanguage: workspace.language,
        defaultReplyFrequency,
        workspaceTimezone: workspace.timezone ?? undefined,
        voiceReply,
        voiceChoice,
      })
    } finally {
      clearInterval(typingIntervalId)
    }

    if (aiResult && !aiResult.usedFallbackText) {
      // AI produced its own response; bot_received emit happens inside
      // sendChatMessage via trackingContext (first streamed part only).
      return
    }

    if (aiResult?.usedFallbackText) {
      // The tool-call fallback branch inside runAIReply already resolved
      // this — either by sending the default reply flow or the canned
      // fallback text — so don't trigger the default reply flow again here.
      if (messageId) {
        await emit("analytics:dashboard", {
          eventType: "message:bot_received",
          workspaceId: conversation.workspaceId,
          conversationId: conversation.id,
          channel: contactInbox.channel,
          inboxId: contactInbox.inboxId,
          messageId,
          occurredAt: new Date(),
          hasResponse: true,
          responseType: "ai_agent",
          routeType: "agent",
          result: "fallback",
          aiProvider: aiResult.provider,
          metadata: {
            latency: Date.now() - startTime,
            fallbackReason: "no_intent_match",
            toolStats: aiResult.toolStats,
            triggerContext: {
              triggerSource: "worker",
              triggerHandler: "triggerAutomatedResponse",
              triggerType: "bot_response_ai_agent_fallback_text",
            },
          },
        })
      }
      return
    }

    // AI agent exists but failed to produce any response at all → fallback flow.
    const defaultReplyResult = await triggerDefaultReplyFlow({
      workspaceId: conversation.workspaceId,
      defaultReplyFlowId: workspace.defaultReply,
      defaultReplyFrequency,
      conversation,
      contactInbox,
      triggerMessageId: messageId,
      triggerMessageCreatedAt: triggerMessage?.createdAt,
      trackingContext: messageId
        ? {
            aiProvider: "none",
            conversationId: conversation.id,
            messageId,
            responseType: "flow",
            startTime,
            triggerType: "bot_response_default_reply_flow_ai_failed",
            workspaceId: conversation.workspaceId,
          }
        : undefined,
    })
    if (defaultReplyResult !== "triggered" && messageId) {
      await emit("analytics:dashboard", {
        eventType: "message:bot_received",
        workspaceId: conversation.workspaceId,
        conversationId: conversation.id,
        channel: contactInbox.channel,
        inboxId: contactInbox.inboxId,
        messageId,
        occurredAt: new Date(),
        hasResponse: false,
        responseType: "ai_agent",
        routeType: "agent",
        result: "fallback",
        aiProvider: "none",
        metadata: {
          latency: Date.now() - startTime,
          fallbackReason: "no_intent_match",
          triggerContext: {
            triggerSource: "worker",
            triggerHandler: "triggerAutomatedResponse",
            triggerType: "bot_response_ai_agent_failed",
          },
        },
      })
    }
  } catch (error) {
    const normalizedError = normalizeError(error)
    logger.error(
      {
        err: normalizedError,
        conversationId: conversation.id,
        workspaceId: conversation.workspaceId,
      },
      "[automated-response] triggerAutomatedResponse failed",
    )
    if (isMessageStorageError(error)) {
      throw error
    }
  }
}

function getFileOnlySystemFunctionIds(input: {
  hasDocument: boolean
  hasImage: boolean
}): string[] {
  const systemFunctionIds: string[] = []

  if (input.hasImage) {
    systemFunctionIds.push(systemFunctionNames.imageReader)
  }

  if (input.hasDocument) {
    systemFunctionIds.push(systemFunctionNames.documentReader)
  }

  return systemFunctionIds
}

function getFileOnlyPrompt(input: {
  hasAudio: boolean
  audioTranscribed: boolean
  hasDocument: boolean
  hasImage: boolean
  language?: string
}): string {
  const isArabic = input.language?.toLowerCase().startsWith("ar") ?? false

  if (input.hasAudio && input.audioTranscribed) {
    return "The attached voice message has been transcribed above. Answer the user's spoken request directly."
  }

  if (input.hasAudio) {
    return "I uploaded a voice message, but it could not be transcribed. Ask me to resend it or write the request as text."
  }

  if (input.hasImage && !input.hasDocument) {
    return isArabic
      ? "أرفقت صورة. حلّلها وقدّم ملخصًا قصيرًا بالعربية، ثم اسألني عن التفصيل المحدد الذي أريد معرفة المزيد عنه."
      : "I uploaded an image. Please analyze it, provide a short summary, then ask what specific detail I want to know more about."
  }

  if (input.hasDocument && !input.hasImage) {
    return "I uploaded a document. Please read it, provide a short summary, then ask what specific part I want to know more about."
  }

  return "I uploaded one or more files. Please inspect the supported attachment, provide a short summary, then ask what specific detail I want to know more about."
}
