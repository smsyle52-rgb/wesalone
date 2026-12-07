import Image from "next/image"
import Link from "next/link"
import { useTranslations } from "next-intl"

/** The Wesal One wordmark: the cyan W with the Arabic and English names. */
export function BrandLogo() {
  const t = useTranslations("site")

  return (
    <Link
      aria-label={t("nav.home")}
      className="flex shrink-0 items-center gap-2.5"
      href="/"
    >
      <Image
        alt=""
        className="h-8 w-auto drop-shadow-[0_0_12px_rgba(34,211,238,0.35)]"
        height={498}
        priority
        src="/assets/wesal/wesal-w.png"
        width={742}
      />
      <span className="flex flex-col leading-none">
        <span className="font-bold text-lg">{t("brand")}</span>
        <span className="mt-0.5 font-medium text-[10px] text-muted-foreground rtl:tracking-[0.2em]">
          {t("brandAlt")}
        </span>
      </span>
    </Link>
  )
}
