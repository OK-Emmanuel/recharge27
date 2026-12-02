import { Reveal } from "@/components/reveal"
import { container, SectionHeading } from "@/components/landing/section-heading"

const principles = [
  {
    word: "Think",
    text: "You have to understand wealth before you can build it. We look at how money, markets, risk and reputation work, so you can make decisions on reasoning and leave the rumours alone.",
  },
  {
    word: "Build",
    text: "Assets, brands, relationships and health all compound when you build them deliberately. Every session gives you something you can start on Monday.",
  },
  {
    word: "Execute",
    text: "Insight is no use until you act on it. We set up the room to push you from understanding to commitment, and the practitioners in it set the standard.",
  },
]

export function Philosophy() {
  return (
    <section id="philosophy" className="border-t border-line py-24 sm:py-32">
      <div className={container}>
        <div className="grid gap-16 lg:grid-cols-[1fr_1.1fr] lg:gap-24">
          <SectionHeading eyebrow="The philosophy" title={<>Fortune sides with <em>him who dares.</em></>}>
            Ratio Fortunae means the logic of wealth. Most people treat fortune as luck and wait for it. We treat it as
            a discipline you can study, plan and practise, and Wealth Lab is for people who want to do that work in
            good company.
          </SectionHeading>

          <ol className="space-y-px overflow-hidden rounded-xl border border-line bg-line">
            {principles.map((principle, index) => (
              <Reveal as="li" key={principle.word} delay={index * 120} className="grid gap-4 bg-card p-7 sm:grid-cols-[8rem_1fr] sm:p-9">
                <span className="font-serif text-3xl font-light text-accent-bright">{principle.word}</span>
                <p className="leading-relaxed text-mist">{principle.text}</p>
              </Reveal>
            ))}
          </ol>
        </div>
      </div>
    </section>
  )
}
