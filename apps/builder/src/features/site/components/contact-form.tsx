"use client"

import { Mail, MessageCircle } from "lucide-react"
import { useTranslations } from "next-intl"
import { type FormEvent, useState } from "react"
import { SUPPORT_EMAIL, whatsappUrl } from "@/features/site/data"

const inputClass =
  "w-full rounded-xl border border-border bg-background/60 px-4 py-3 text-sm outline-none transition focus:border-brand focus:ring-2 focus:ring-brand/30"

/**
 * Contact form with no server behind it: the message opens, already written,
 * in WhatsApp (the main channel) or the visitor's mail app. Nothing is stored,
 * so there is no inbox to spam and no personal data kept by the site.
 */
export function ContactForm() {
  const t = useTranslations("site.pages.contact.form")
  const [name, setName] = useState("")
  const [contact, setContact] = useState("")
  const [message, setMessage] = useState("")

  const composed = () =>
    [
      t("greeting", { name: name.trim() }),
      message.trim(),
      contact.trim() ? t("contactLine", { contact: contact.trim() }) : "",
    ]
      .filter(Boolean)
      .join("\n\n")

  const sendWhatsapp = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    window.open(whatsappUrl(composed()), "_blank", "noopener")
  }

  const sendEmail = () => {
    const query = new URLSearchParams({
      subject: t("subject"),
      body: composed(),
    })
    window.location.href = `mailto:${SUPPORT_EMAIL}?${query.toString().replaceAll("+", "%20")}`
  }

  return (
    <form
      className="rounded-2xl border border-border bg-card/40 p-6 sm:p-8"
      onSubmit={sendWhatsapp}
    >
      <h2 className="font-semibold text-xl">{t("title")}</h2>
      <p className="mt-2 text-muted-foreground text-sm">{t("intro")}</p>
      <div className="mt-6 grid gap-4 sm:grid-cols-2">
        <label className="flex flex-col gap-2 text-sm">
          {t("name")}
          <input
            autoComplete="name"
            className={inputClass}
            maxLength={100}
            name="name"
            onChange={(event) => setName(event.target.value)}
            required
            value={name}
          />
        </label>
        <label className="flex flex-col gap-2 text-sm">
          {t("contact")}
          <input
            autoComplete="tel"
            className={inputClass}
            dir="ltr"
            maxLength={120}
            name="contact"
            onChange={(event) => setContact(event.target.value)}
            value={contact}
          />
        </label>
        <label className="flex flex-col gap-2 text-sm sm:col-span-2">
          {t("message")}
          <textarea
            className={`${inputClass} min-h-32`}
            maxLength={2000}
            name="message"
            onChange={(event) => setMessage(event.target.value)}
            required
            value={message}
          />
        </label>
      </div>
      <div className="mt-6 flex flex-wrap gap-3">
        <button
          className="inline-flex items-center gap-2 rounded-full bg-brand px-6 py-3 font-semibold text-brand-foreground text-sm transition hover:brightness-110"
          type="submit"
        >
          <MessageCircle aria-hidden className="size-4" />
          {t("sendWhatsapp")}
        </button>
        <button
          className="inline-flex items-center gap-2 rounded-full border border-border px-6 py-3 font-semibold text-sm transition hover:border-brand/60"
          onClick={(event) => {
            const form = event.currentTarget.form
            if (form?.reportValidity()) {
              sendEmail()
            }
          }}
          type="button"
        >
          <Mail aria-hidden className="size-4" />
          {t("sendEmail")}
        </button>
      </div>
    </form>
  )
}
