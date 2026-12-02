import { Chat01Icon, Door01Icon, UserMultiple02Icon } from "@hugeicons/core-free-icons"
import { Icon } from "@/components/icon"
import { Reveal } from "@/components/reveal"
import { container, SectionHeading } from "@/components/landing/section-heading"

const areas = [
  {
    title: "Financial Intelligence & Wealth Investment",
    line: "How money works, and how to build assets that secure your future",
    text: "Learn to structure your finances so your wealth grows and stays protected over a lifetime, from investing and tax to a retirement you plan for.",
  },
  {
    title: "Health, Protection & Longevity",
    line: "Protect your life, keep your health and stay capable for longer",
    text: "We cover insurance, preventive care and a way of living you can sustain, because wealth is only useful if you have the health to enjoy it.",
  },
  {
    title: "Influence, Etiquette & Elite Conduct",
    line: "Conduct, communication, relationships and access",
    text: "Once you're in an influential room, you need to know how to behave in it. This session teaches the standards those rooms expect.",
  },
  {
    title: "Brand, Authority & Power",
    line: "Staying credible as AI changes the market, and reading business politics clearly",
    text: "Build a brand people trust, and learn to read the power dynamics behind every serious negotiation.",
  },
]

const experiences = [
  {
    icon: Chat01Icon,
    title: "Panel & Interactive Q&A",
    text: "The panel talks with the room, behind closed doors. Challenge any idea you hear and put your questions straight to the people on stage.",
  },
  {
    icon: UserMultiple02Icon,
    title: "The Three Circles",
    text: "You join a team, work through a real scenario and present your solution under pressure. Teams compete for the prize.",
  },
  {
    icon: Door01Icon,
    title: "The Hot Seat",
    text: "One participant brings a real challenge from their business. The room examines it with them, then offers practical help they can use.",
  },
]

export function Programme() {
  return (
    <section id="programme" className="border-t border-line bg-ink-soft py-24 sm:py-32">
      <div className={container}>
        <SectionHeading eyebrow="The programme" title={<>Four disciplines, <em>taught as one.</em></>}>
          The sessions build on each other into one argument: how you make wealth, how you protect it, and how you carry
          yourself once you have it.
        </SectionHeading>

        <ol className="mt-16 divide-y divide-line border-y border-line">
          {areas.map((area, index) => (
            <Reveal as="li" key={area.title} className="grid gap-4 py-9 md:grid-cols-[5rem_1.2fr_1fr] md:gap-10">
              <span className="font-serif text-4xl font-light text-gold-deep">0{index + 1}</span>
              <div>
                <h3 className="font-serif text-2xl text-ivory sm:text-3xl">{area.title}</h3>
                <p className="mt-2 text-sm tracking-wide text-accent-bright">{area.line}</p>
              </div>
              <p className="leading-relaxed text-mist">{area.text}</p>
            </Reveal>
          ))}
        </ol>

        <div className="mt-24">
          <Reveal>
            <p className="eyebrow">Beyond the stage</p>
            <h3 className="section-title mt-4 text-3xl text-ivory sm:text-4xl">Three ways you take part</h3>
          </Reveal>
          <ul className="mt-10 grid gap-6 md:grid-cols-3">
            {experiences.map((item, index) => (
              <Reveal as="li" key={item.title} delay={index * 120} className="card-surface rounded-xl p-8 transition-colors duration-300 hover:border-accent-bright">
                <Icon icon={item.icon} size={30} className="text-gold-deep" />
                <h4 className="mt-6 font-serif text-2xl text-ivory">{item.title}</h4>
                <p className="mt-3 leading-relaxed text-mist">{item.text}</p>
              </Reveal>
            ))}
          </ul>
        </div>
      </div>
    </section>
  )
}
