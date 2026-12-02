import Link from "next/link"
import { ArrowUpRight01Icon } from "@hugeicons/core-free-icons"
import { Icon } from "@/components/icon"
import { Reveal } from "@/components/reveal"
import { container, SectionHeading } from "@/components/landing/section-heading"

const cards = [
  {
    href: "/your-voice",
    eyebrow: "Your Voice",
    title: "Help shape the programme.",
    text: "If you've been to Wealth Lab before, tell us what mattered, what we should do better and what you want next. We plan the programme around your answers.",
    cta: "Share your voice",
  },
  {
    href: "/wealth-courtiers",
    eyebrow: "The Wealth Courtiers",
    title: "Grace in conduct. Excellence in service.",
    text: "Wealth Courtiers are the volunteers we trust to make the two days go smoothly. They work behind the scenes, take the initiative when something needs doing, and learn from the company around them while they serve. We read every application carefully.",
    cta: "Become a Courtier",
  },
]

export function Community() {
  return (
    <section id="community" className="border-t border-line bg-ink-soft py-24 sm:py-32">
      <div className={container}>
        <SectionHeading eyebrow="The community" title={<>Built by the people <em>who show up.</em></>}>
          Participants tell us what belongs on the programme, and volunteers look after the room. Both hold themselves
          to the standard they come here to learn.
        </SectionHeading>

        <ul className="mt-16 grid gap-6 lg:grid-cols-2">
          {cards.map((card, index) => (
            <Reveal as="li" key={card.href} delay={index * 120}>
              <Link href={card.href} className="card-surface group flex h-full flex-col rounded-2xl p-9 transition-colors duration-300 hover:border-accent-bright sm:p-12">
                <p className="eyebrow">{card.eyebrow}</p>
                <h3 className="section-title mt-5 text-3xl text-ivory sm:text-4xl">{card.title}</h3>
                <p className="mt-5 flex-1 leading-relaxed text-mist">{card.text}</p>
                <span className="mt-8 inline-flex items-center gap-2 text-[0.72rem] tracking-[0.22em] text-gold-deep uppercase transition-all duration-300 group-hover:gap-3">
                  {card.cta} <Icon icon={ArrowUpRight01Icon} size={16} />
                </span>
              </Link>
            </Reveal>
          ))}
        </ul>
      </div>
    </section>
  )
}
