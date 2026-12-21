import { Chat01Icon, Door01Icon, Tick02Icon, UserMultiple02Icon } from "@hugeicons/core-free-icons"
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
    title: "Brand, Authority & Power",
    line: "Staying credible as AI changes the market, and reading business politics clearly",
    text: "Build a brand people trust, and learn to read the power dynamics behind every serious negotiation.",
  },
  {
    title: "Influence, Etiquette & Elite Conduct",
    line: "Conduct, communication, relationships and access",
    text: "Once you're in an influential room, you need to know how to behave in it. This session teaches the standards those rooms expect.",
  },
  {
    title: "Health, Protection & Longevity",
    line: "Protect your life, keep your health and stay capable for longer",
    text: "We cover insurance, preventive care and a way of living you can sustain, because wealth is only useful if you have the health to enjoy it.",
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

const hotSeatTracks = [
  {
    number: "01",
    title: "Present a real business challenge",
    intro: "Walk the room through what you're facing, explaining:",
    points: ["The situation", "What you've tried", "What's at stake", "The kind of help you want"],
  },
  {
    number: "02",
    title: "Share a real business success",
    intro: "Open up a win worth studying, explaining:",
    points: [
      "The success story",
      "How you got there",
      "How others can apply it",
      "Answers to questions asked by fellow executives",
    ],
  },
]

export function Programme() {
  return (
    <section id="programme" className="border-t border-line bg-ink-soft py-24 sm:py-32">
      <div className={container}>
        <SectionHeading eyebrow="The programme" title={<>Four Areas We Are Tearing Apart</>}>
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
            <p className="eyebrow">Beyond sitting and listening</p>
            <h3 className="section-title mt-4 text-3xl text-ivory sm:text-4xl">It&apos;s a Community, Not an Event</h3>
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

        <Reveal className="mt-16 overflow-hidden rounded-2xl border border-line bg-card">
          <div className="grid gap-10 p-8 sm:p-12 lg:grid-cols-[1fr_1.35fr] lg:items-start lg:gap-14">
            <div>
              <p className="eyebrow">Hot seat structure</p>
              <h3 className="section-title mt-4 text-3xl text-ivory sm:text-4xl">
                What&apos;s the Hot Seat <em>about?</em>
              </h3>
              <p className="mt-5 leading-relaxed text-pretty text-mist">
                Our program is designed to be small and to only include experienced professionals like you, to help you
                break through a real business challenge by giving you honest, practical feedback you wouldn&apos;t get
                on your own.
              </p>
            </div>

            <div className="grid gap-6 sm:grid-cols-2">
              {hotSeatTracks.map((track) => (
                <div key={track.number} className="rounded-xl border border-line bg-ink-soft/70 p-6 sm:p-7">
                  <span className="font-serif text-2xl font-light text-gold-deep">{track.number}</span>
                  <h4 className="mt-3 font-serif text-2xl text-ivory">{track.title}</h4>
                  <p className="mt-2 text-sm leading-relaxed text-mist">{track.intro}</p>
                  <ul className="mt-5 space-y-2.5 border-t border-line pt-5 text-sm text-mist">
                    {track.points.map((point) => (
                      <li key={point} className="flex items-start gap-2.5">
                        <Icon icon={Tick02Icon} size={16} className="mt-0.5 shrink-0 text-accent-bright" />
                        <span>{point}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>
          </div>
        </Reveal>
      </div>
    </section>
  )
}
