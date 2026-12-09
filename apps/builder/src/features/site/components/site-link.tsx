import Link from "next/link"
import type { ComponentProps } from "react"
import { isSitePath } from "@/features/site/data"

const QUERY_OR_HASH = /[?#]/

/**
 * A link from a public site page. Site pages share a slimmed message catalog
 * (see client-messages.ts) that a client-side navigation would carry into the
 * app, where its components would find their strings missing. So only links
 * between site pages navigate client-side; any other target (sign in, sign
 * up) loads as a full page and gets the app's complete catalog.
 */
export function SiteLink({
  href,
  ...props
}: Omit<ComponentProps<"a">, "href"> & { href: string }) {
  if (isSitePath(href.split(QUERY_OR_HASH)[0] ?? href)) {
    return <Link href={href} {...props} />
  }
  return <a href={href} {...props} />
}
