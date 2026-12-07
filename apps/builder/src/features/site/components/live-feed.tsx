"use client"

import {
  SiFacebook,
  SiInstagram,
  SiMessenger,
  SiWhatsapp,
} from "@icons-pack/react-simple-icons"
import { AnimatedList } from "@/components/velora/animated-list"

export type LiveFeedItem = { title: string; meta: string }

const channelIcons = [
  { match: /whatsapp|واتساب/i, Icon: SiWhatsapp, color: "#25D366" },
  { match: /instagram|إنستغرام/i, Icon: SiInstagram, color: "#E4405F" },
  { match: /messenger|ماسنجر/i, Icon: SiMessenger, color: "#0084FF" },
  { match: /facebook|فيسبوك/i, Icon: SiFacebook, color: "#1877F2" },
]

/**
 * A stream of tasks the AI employee finishes, one popping in every couple of
 * seconds (Velora's animated list). The channel icon is picked from the
 * item's meta line so the copy stays the only source of truth.
 */
export function LiveFeed({ items }: { items: LiveFeedItem[] }) {
  return (
    <div className="relative h-[26rem] overflow-hidden [mask-image:linear-gradient(to_bottom,black_70%,transparent)]">
      <AnimatedList delay={1800}>
        {items.map((item) => {
          const channel =
            channelIcons.find((entry) => entry.match.test(item.meta)) ??
            channelIcons[0]
          return (
            <figure
              className="flex items-center gap-3 rounded-2xl border border-border bg-card/80 p-4 shadow-foreground/5 shadow-sm backdrop-blur"
              key={item.title}
            >
              <span
                className="grid size-10 shrink-0 place-items-center rounded-xl"
                style={{
                  backgroundColor: `${channel.color}1f`,
                  color: channel.color,
                }}
              >
                <channel.Icon aria-hidden className="size-5" />
              </span>
              <figcaption className="min-w-0">
                <p className="truncate font-medium">{item.title}</p>
                <p className="text-muted-foreground text-xs">{item.meta}</p>
              </figcaption>
            </figure>
          )
        })}
      </AnimatedList>
    </div>
  )
}
