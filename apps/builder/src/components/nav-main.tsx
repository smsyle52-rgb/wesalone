"use client"

import { Badge } from "@chatbotx.io/ui/components/ui/badge"
import {
  SidebarGroup,
  SidebarGroupLabel,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  useSidebar,
} from "@chatbotx.io/ui/components/ui/sidebar"
import { ChevronDownIcon, type LucideIcon } from "lucide-react"
import Link from "next/link"
import { usePathname } from "next/navigation"
import { useEffect, useState } from "react"

type NavItem = {
  title: string
  url: string
  icon?: LucideIcon
  isActive?: boolean
  items?: { title: string; url: string }[]
  crossZone?: boolean
  disabled?: boolean
  badge?: string
}

/** The collapsed rail hides the tag, so the tooltip it shows instead carries it. */
export const navItemTooltip = (
  item: Pick<NavItem, "badge" | "title">,
): string => (item.badge ? `${item.title} (${item.badge})` : item.title)

function NavItemContent({
  item,
  className,
  isDisabled,
  isCrossZone,
  onNavigate,
}: {
  item: NavItem
  className: string
  isDisabled: boolean
  isCrossZone: boolean
  onNavigate: () => void
}) {
  const label = (
    <>
      {item.icon && <item.icon className="size-5 shrink-0" />}
      <span className="truncate">{item.title}</span>
      {item.badge ? (
        <Badge
          className="ms-auto px-1.5 text-[0.625rem] uppercase group-data-[collapsible=icon]:hidden"
          variant="secondary"
        >
          {item.badge}
        </Badge>
      ) : null}
    </>
  )

  if (isDisabled) {
    return <span className={className}>{label}</span>
  }

  if (isCrossZone) {
    // Cross-zone: use <a> to force full navigation outside the Next router
    return (
      <a
        className={className}
        href={item.url}
        onClick={onNavigate}
        rel="noopener noreferrer"
        target="_blank"
      >
        {label}
      </a>
    )
  }

  return (
    <Link className={className} href={item.url} onClick={onNavigate}>
      {label}
    </Link>
  )
}

export function NavMain({
  items,
  label,
  crossZone = false,
  disabledTooltip,
  collapsible = false,
}: {
  items: NavItem[]
  label?: string
  crossZone?: boolean
  disabledTooltip?: string
  /** Wesal: the label folds the section open and closed. */
  collapsible?: boolean
}) {
  const pathname = usePathname()
  const { setOpenMobile, state, isMobile } = useSidebar()
  const hasActiveItem = items.some(
    (item) => pathname.startsWith(item.url) || item.isActive,
  )
  const [isOpen, setIsOpen] = useState(hasActiveItem)
  useEffect(() => {
    if (hasActiveItem) {
      setIsOpen(true)
    }
  }, [hasActiveItem])
  // The icon-only rail has no labels to click, so it always shows every item.
  const showItems =
    !collapsible || isOpen || (state === "collapsed" && !isMobile)

  // On mobile the sidebar is a Sheet rendered over the page. Navigating leaves
  // it open on top of the destination, so close it as the link is followed.
  // No-op on desktop, where `openMobile` is not read.
  const closeMobileSidebar = () => setOpenMobile(false)

  return (
    <SidebarGroup>
      {label && collapsible && (
        <SidebarGroupLabel
          render={
            <button
              aria-expanded={isOpen}
              className="w-full cursor-pointer justify-between"
              onClick={() => setIsOpen((open) => !open)}
              type="button"
            />
          }
        >
          <span>{label}</span>
          <ChevronDownIcon
            className={`transition-transform ${isOpen ? "" : "rotate-90"}`}
          />
        </SidebarGroupLabel>
      )}
      {label && !collapsible && <SidebarGroupLabel>{label}</SidebarGroupLabel>}
      {showItems && (
        <SidebarMenu>
          {items.map((item) => {
            const isActive = pathname.startsWith(item.url) || item.isActive
            const linkClass = `flex w-full items-center gap-2 p-2 ${isActive ? "dark:text-gray-50" : "dark:text-gray-400"}`
            const isDisabled = Boolean(item.disabled)
            return (
              <SidebarMenuItem key={item.title}>
                <SidebarMenuButton
                  aria-disabled={isDisabled}
                  className="h-9 cursor-pointer p-0"
                  isActive={isActive}
                  tooltip={isDisabled ? disabledTooltip : navItemTooltip(item)}
                >
                  <NavItemContent
                    className={linkClass}
                    isCrossZone={crossZone || Boolean(item.crossZone)}
                    isDisabled={isDisabled}
                    item={item}
                    onNavigate={closeMobileSidebar}
                  />
                </SidebarMenuButton>
              </SidebarMenuItem>
            )
          })}
        </SidebarMenu>
      )}
    </SidebarGroup>
  )
}
