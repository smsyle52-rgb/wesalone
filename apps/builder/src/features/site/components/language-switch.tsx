"use client"

import { Globe } from "lucide-react"
import { useRouter } from "next/navigation"
import { useLocale, useTranslations } from "next-intl"
import { useTransition } from "react"
import { setUserLocale } from "@/lib/locale"
import { cn } from "@/lib/utils"

/** Toggles between Arabic and English and pins the choice in the cookie. */
export function LanguageSwitch({ className }: { className?: string }) {
  const t = useTranslations("site.nav")
  const locale = useLocale()
  const router = useRouter()
  const [pending, startTransition] = useTransition()

  return (
    <button
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full border border-border px-3 py-1.5 text-muted-foreground text-sm transition-colors hover:text-foreground disabled:opacity-60",
        className,
      )}
      disabled={pending}
      onClick={() =>
        startTransition(async () => {
          await setUserLocale(locale === "ar" ? "en" : "ar")
          router.refresh()
        })
      }
      type="button"
    >
      <Globe aria-hidden className="size-4" />
      {t("language")}
    </button>
  )
}
