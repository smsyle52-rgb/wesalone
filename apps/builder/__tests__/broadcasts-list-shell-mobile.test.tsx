import { act } from "react"
import { createRoot, type Root } from "react-dom/client"
import { afterEach, describe, expect, test, vi } from "vitest"
import { BroadcastsListShell } from "@/features/broadcasts/components/broadcasts-list-shell"

vi.mock("next-intl", () => ({
  useTranslations: () => (key: string) => key,
}))

let mobile = true
vi.mock("@chatbotx.io/ui/hooks/use-mobile", () => ({
  useIsMobile: () => mobile,
}))

const setClientCookie = vi.fn()
vi.mock("@/lib/cookies", () => ({
  setClientCookie: (...args: unknown[]) => setClientCookie(...args),
}))

vi.mock("@/features/broadcasts/components/broadcasts-toolbar", () => ({
  BroadcastsToolbar: ({
    onOpenPanel,
    panelOpen,
  }: {
    onOpenPanel: () => void
    panelOpen: boolean
  }) =>
    panelOpen ? null : (
      <button data-testid="open-panel" onClick={onOpenPanel} type="button" />
    ),
}))

vi.mock("@/features/broadcasts/components/broadcast-status-panel", () => ({
  BroadcastStatusPanel: ({
    open,
    onSelect,
    className,
  }: {
    open: boolean
    onSelect?: () => void
    className?: string
  }) =>
    open ? (
      <aside className={className} data-testid="panel">
        <button data-testid="pick" onClick={() => onSelect?.()} type="button" />
      </aside>
    ) : null,
}))

let container: HTMLDivElement | null = null
let root: Root | null = null

function render(defaultPanelOpen: boolean) {
  container = document.createElement("div")
  document.body.appendChild(container)
  root = createRoot(container)
  act(() => {
    root?.render(
      <BroadcastsListShell defaultPanelOpen={defaultPanelOpen}>
        <p>list</p>
      </BroadcastsListShell>,
    )
  })
  return container
}

const click = (el: Element | null) => {
  act(() => {
    ;(el as HTMLElement).click()
  })
}

afterEach(() => {
  act(() => {
    root?.unmount()
  })
  container?.remove()
  container = null
  root = null
  mobile = true
  setClientCookie.mockReset()
})

describe("BroadcastsListShell on a phone", () => {
  test("starts with the status panel closed even when the cookie says open", () => {
    const el = render(true)
    expect(el.querySelector('[data-testid="panel"]')).toBeNull()
    expect(el.querySelector('[data-testid="open-panel"]')).not.toBeNull()
  })

  test("opens the panel as an overlay and closes it after a pick, without touching the cookie", () => {
    const el = render(true)
    click(el.querySelector('[data-testid="open-panel"]'))
    const panel = el.querySelector('[data-testid="panel"]')
    expect(panel?.className).toContain("absolute")

    click(el.querySelector('[data-testid="pick"]'))
    expect(el.querySelector('[data-testid="panel"]')).toBeNull()
    expect(setClientCookie).not.toHaveBeenCalled()
  })

  test("the backdrop closes the panel", () => {
    const el = render(false)
    click(el.querySelector('[data-testid="open-panel"]'))
    click(el.querySelector('button[aria-label="broadcasts.panel.collapse"]'))
    expect(el.querySelector('[data-testid="panel"]')).toBeNull()
  })
})

describe("BroadcastsListShell on desktop", () => {
  test("keeps the cookie's open state and the inline panel", () => {
    mobile = false
    const el = render(true)
    const panel = el.querySelector('[data-testid="panel"]')
    expect(panel).not.toBeNull()
    expect(panel?.className ?? "").not.toContain("absolute")
  })
})
