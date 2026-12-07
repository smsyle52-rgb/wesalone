import Image from "next/image"
import Link from "next/link"
import { useTranslations } from "next-intl"

export function BrandLogo() {
  const t = useTranslations("site.nav")

  return (
    <Link
      aria-label={t("home")}
      className="flex shrink-0 items-center"
      href="/"
    >
      <Image
        alt={t("home")}
        className="site-light:hidden h-9 w-auto"
        height={96}
        priority
        src="/brand/logo_white.svg"
        width={330}
      />
      <Image
        alt={t("home")}
        className="site-light:block hidden h-9 w-auto"
        height={96}
        src="/brand/logo_black.svg"
        width={330}
      />
    </Link>
  )
}
