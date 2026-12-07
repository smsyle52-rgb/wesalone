"use client"

import { Cookie } from "lucide-react"
import Link from "next/link"
import Script from "next/script"
import { useTranslations } from "next-intl"
import { useEffect, useState } from "react"

/**
 * First-visit cookie banner plus the analytics it guards.
 *
 * Google Analytics and the Meta Pixel are not in the page at all until the
 * visitor accepts their category — rejecting means the scripts are never
 * requested, not that they load and stay quiet. The choice lives in a
 * first-party cookie for a year; the footer's "Cookie settings" link reopens
 * the banner by dispatching `OPEN_EVENT`.
 */

const COOKIE = "wesal_consent"
const MAX_AGE = 60 * 60 * 24 * 365
export const OPEN_EVENT = "wesal:open-cookie-settings"

type Consent = { analytics: boolean; marketing: boolean }

function readConsent(): Consent | null {
  const raw = document.cookie
    .split("; ")
    .find((part) => part.startsWith(`${COOKIE}=`))
    ?.slice(COOKIE.length + 1)
  if (!raw) {
    return null
  }
  const [analytics, marketing] = decodeURIComponent(raw).split(",")
  return { analytics: analytics === "1", marketing: marketing === "1" }
}

function writeConsent(consent: Consent) {
  const value = `${consent.analytics ? 1 : 0},${consent.marketing ? 1 : 0}`
  // biome-ignore lint/suspicious/noDocumentCookie: a plain first-party cookie is the simplest store readable on the next visit before any script runs
  document.cookie = `${COOKIE}=${encodeURIComponent(value)}; Max-Age=${MAX_AGE}; Path=/; SameSite=Lax`
}

export function CookieConsent({
  gaId,
  pixelId,
}: {
  gaId?: string
  pixelId?: string
}) {
  const t = useTranslations("site.cookies")
  const [consent, setConsent] = useState<Consent | null>(null)
  const [open, setOpen] = useState(false)
  const [customizing, setCustomizing] = useState(false)
  const [draft, setDraft] = useState<Consent>({
    analytics: true,
    marketing: true,
  })

  useEffect(() => {
    const saved = readConsent()
    setConsent(saved)
    setOpen(saved === null)
    const reopen = () => {
      setDraft(readConsent() ?? { analytics: true, marketing: true })
      setCustomizing(true)
      setOpen(true)
    }
    window.addEventListener(OPEN_EVENT, reopen)
    return () => window.removeEventListener(OPEN_EVENT, reopen)
  }, [])

  const save = (next: Consent) => {
    const withdrawn =
      consent !== null &&
      ((consent.analytics && !next.analytics) ||
        (consent.marketing && !next.marketing))
    writeConsent(next)
    setConsent(next)
    setOpen(false)
    setCustomizing(false)
    // A script that already ran cannot be unloaded; reload so it is gone.
    if (withdrawn) {
      window.location.reload()
    }
  }

  return (
    <>
      {consent?.analytics && gaId && (
        <>
          <Script
            src={`https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(gaId)}`}
            strategy="afterInteractive"
          />
          <Script id="wesal-ga" strategy="afterInteractive">
            {`window.dataLayer=window.dataLayer||[];function gtag(){dataLayer.push(arguments);}gtag('js',new Date());gtag('config',${JSON.stringify(gaId)});`}
          </Script>
        </>
      )}
      {consent?.marketing && pixelId && (
        <Script id="wesal-pixel" strategy="afterInteractive">
          {`!function(f,b,e,v,n,t,s){if(f.fbq)return;n=f.fbq=function(){n.callMethod?n.callMethod.apply(n,arguments):n.queue.push(arguments)};if(!f._fbq)f._fbq=n;n.push=n;n.loaded=!0;n.version='2.0';n.queue=[];t=b.createElement(e);t.async=!0;t.src=v;s=b.getElementsByTagName(e)[0];s.parentNode.insertBefore(t,s)}(window,document,'script','https://connect.facebook.net/en_US/fbevents.js');fbq('init',${JSON.stringify(pixelId)});fbq('track','PageView');`}
        </Script>
      )}

      {open && (
        <section
          aria-labelledby="wesal-cookie-title"
          className="fixed inset-x-3 bottom-3 z-[60] mx-auto max-w-xl rounded-2xl border border-border bg-card/95 p-5 shadow-2xl backdrop-blur-xl sm:inset-x-6 sm:bottom-6"
        >
          <div className="flex items-start gap-3">
            <Cookie aria-hidden className="mt-0.5 size-5 shrink-0 text-brand" />
            <div className="space-y-2">
              <h2 className="font-semibold" id="wesal-cookie-title">
                {t("title")}
              </h2>
              <p className="text-muted-foreground text-sm leading-6">
                {t("description")}{" "}
                <Link className="text-brand underline" href="/cookies">
                  {t("policy")}
                </Link>
              </p>
            </div>
          </div>

          {customizing && (
            <div className="mt-4 space-y-3">
              <ConsentRow
                checked
                description={t("necessaryDescription")}
                disabledLabel={t("alwaysOn")}
                label={t("necessary")}
              />
              <ConsentRow
                checked={draft.analytics}
                description={t("analyticsDescription")}
                label={t("analytics")}
                onChange={(analytics) =>
                  setDraft((value) => ({ ...value, analytics }))
                }
              />
              <ConsentRow
                checked={draft.marketing}
                description={t("marketingDescription")}
                label={t("marketing")}
                onChange={(marketing) =>
                  setDraft((value) => ({ ...value, marketing }))
                }
              />
            </div>
          )}

          <div className="mt-4 flex flex-wrap gap-2">
            {customizing ? (
              <button
                className="rounded-full bg-brand px-4 py-2 font-semibold text-brand-foreground text-sm"
                onClick={() => save(draft)}
                type="button"
              >
                {t("save")}
              </button>
            ) : (
              <>
                <button
                  className="rounded-full bg-brand px-4 py-2 font-semibold text-brand-foreground text-sm"
                  onClick={() => save({ analytics: true, marketing: true })}
                  type="button"
                >
                  {t("acceptAll")}
                </button>
                <button
                  className="rounded-full border border-border px-4 py-2 font-medium text-sm"
                  onClick={() => save({ analytics: false, marketing: false })}
                  type="button"
                >
                  {t("reject")}
                </button>
                <button
                  className="rounded-full px-4 py-2 text-muted-foreground text-sm underline-offset-4 hover:underline"
                  onClick={() => setCustomizing(true)}
                  type="button"
                >
                  {t("customize")}
                </button>
              </>
            )}
          </div>
        </section>
      )}
    </>
  )
}

function ConsentRow({
  label,
  description,
  checked,
  onChange,
  disabledLabel,
}: {
  label: string
  description: string
  checked: boolean
  onChange?: (checked: boolean) => void
  disabledLabel?: string
}) {
  const text = (
    <span>
      <span className="block font-medium text-sm">{label}</span>
      <span className="block text-muted-foreground text-xs leading-5">
        {description}
      </span>
    </span>
  )
  const rowClass =
    "flex items-start justify-between gap-4 rounded-xl border border-border p-3"

  if (disabledLabel) {
    return (
      <div className={rowClass}>
        {text}
        <span className="shrink-0 text-brand text-xs">{disabledLabel}</span>
      </div>
    )
  }

  return (
    <label className={rowClass}>
      {text}
      <input
        checked={checked}
        className="mt-1 size-4 shrink-0 accent-[var(--brand)]"
        onChange={(event) => onChange?.(event.target.checked)}
        type="checkbox"
      />
    </label>
  )
}

export function CookieSettingsButton({ label }: { label: string }) {
  return (
    <button
      className="text-start transition-colors hover:text-foreground"
      onClick={() => window.dispatchEvent(new Event(OPEN_EVENT))}
      type="button"
    >
      {label}
    </button>
  )
}
