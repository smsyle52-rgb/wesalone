import { cn } from "@/lib/utils"

export function SectionHeading({
  eyebrow,
  title,
  description,
  className,
  as: Heading = "h2",
}: {
  eyebrow: string
  title: string
  description?: string
  className?: string
  as?: "h1" | "h2"
}) {
  return (
    <div className={cn("mx-auto max-w-3xl text-center", className)}>
      <p className="font-semibold text-brand text-sm">{eyebrow}</p>
      <Heading className="mt-3 text-balance font-bold text-3xl leading-tight tracking-tight sm:text-4xl lg:text-5xl">
        {title}
      </Heading>
      {description && (
        <p className="mt-5 text-pretty text-lg text-muted-foreground leading-8">
          {description}
        </p>
      )}
    </div>
  )
}

export function Section({
  id,
  className,
  children,
}: {
  id?: string
  className?: string
  children: React.ReactNode
}) {
  return (
    <section
      className={cn(
        "mx-auto max-w-7xl scroll-mt-20 px-5 py-20 lg:px-8 lg:py-28",
        className,
      )}
      id={id}
    >
      {children}
    </section>
  )
}
