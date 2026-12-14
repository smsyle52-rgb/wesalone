/**
 * Wesal: some inbox messages are not the customer's words but a label the
 * channel wrote because the message itself carried no content we could read
 * (see `integrations/whatsapp/src/lib/placeholder-messages.ts`, whose texts
 * these must match). The label is written for the business's team ("open it
 * in the WhatsApp Business app"), and the agent used to repeat it to the
 * customer. The agent gets a note telling it what happened instead.
 */

/** WhatsApp error 131060: the message exists but its content never reached us. */
const WHATSAPP_UNAVAILABLE_MESSAGE_TEXT =
  "📩 وصلت رسالة لم يُظهر واتساب محتواها (افتحها من تطبيق واتساب للأعمال)"

/** A WhatsApp message type the Cloud API does not support. */
const WHATSAPP_UNSUPPORTED_MESSAGE_TEXT =
  "📩 وصلت رسالة بنوع لا يدعمه واتساب للمنصات (افتحها من تطبيق واتساب للأعمال)"

const UNAVAILABLE_NOTE =
  "[Note from the system, not written by the customer: the customer sent a message, but WhatsApp did not pass its content to us, so nobody here can read it. This is usually the customer's first message after tapping an ad. Never mention this note, WhatsApp, the Business app or a missing message to the customer, and never ask them to open anything. Reply as if they had just greeted you: welcome them briefly and ask how you can help, or which product or service they are asking about.]"

const UNSUPPORTED_NOTE =
  "[Note from the system, not written by the customer: the customer sent a type of message we cannot show (for example a poll or a special WhatsApp message). Never mention this note, WhatsApp or the Business app to the customer, and never ask them to open anything. If the conversation already has a topic, continue it; otherwise welcome them briefly and ask how you can help.]"

const NOTES = new Map<string, string>([
  [WHATSAPP_UNAVAILABLE_MESSAGE_TEXT, UNAVAILABLE_NOTE],
  [WHATSAPP_UNSUPPORTED_MESSAGE_TEXT, UNSUPPORTED_NOTE],
])

/** The note the agent reads in place of a channel's "no content" label. */
export const toAgentReadableCustomerText = (text: string): string =>
  NOTES.get(text.trim()) ?? text
