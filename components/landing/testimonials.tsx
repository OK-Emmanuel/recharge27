import Image from "next/image"
import { Reveal } from "@/components/reveal"
import { container, SectionHeading } from "@/components/landing/section-heading"

interface ParticipantTestimonial {
  author: string
  role: string
  paragraphs: string[]
  expectations?: string[]
  note?: string
}

const pastPhotos = [
  {
    src: "/past-images/image1.png",
    alt: "Participants seated around the conference table during a 2025 Wealth Lab strategy session",
    caption: "Working through strategy together in the 2025 room.",
    position: "object-[50%_70%]",
  },
  {
    src: "/past-images/image2.png",
    alt: "Roundtable discussion among participants at the 2025 Wealth Lab gathering",
    caption: "A closed roundtable designed for candour, clarity, and execution.",
    position: "object-[50%_76%]",
  },
] as const

const featuredTestimonial = {
  author: "Community Member",
  role: "2025 Attendee",
  lead: "What stood out most to me about the previous Wealth Lab experience in January was the environment, the network, and the perspective of each and everyone that attended.",
  body: [
    "The facilitators didn't just teach theory; they broke down wealth in a practical, relatable way that shifted how I think about money, growth, and opportunities.",
    "I left Wealth Lab more inspired, focused, and with a clear direction for my business.",
  ],
}

const participantTestimonials: ParticipantTestimonial[] = [
  {
    author: "Dr Segun Adedo",
    role: "2025 Participant",
    paragraphs: [
      "Today's experience was great; it's indeed exclusive. I came in with six expectations: clarity in business, networking, learning more, business scaling, team building, and monetization. All six of my expectations were fully met.",



    ],
  
  },
  {
    author: "Oluwapelumi Olajide",
    role: "2025 Participant",
    paragraphs: [
      "Today was a great one for me.",
      "I gained clarity and structure on how to define my Ideal Client Profile, understand their real needs, and build sustainable offers around them.",
      "It also helped me understand the 6-stage sales funnel, from awareness to retention.",
    ],
  },
  {
    author: "Alice Omotoyosi",
    role: "2025 Participant",
    paragraphs: [
      "I had a great experience at Wealth Lab. It was a really impactful and insightful one. My expectations were met as regards to scalability, identifying my strengths and weaknesses as a freelancer, and knowing where I'm lacking with client retention.",
    ],
  },
  {
    author: "Daniel Samuel Oluwadamilola",
    role: "2025 Participant",
    paragraphs: [
      "Today's experience was eye-opening. I gained the clarity I needed for my business, so now I know exactly how to handle what's next.",
    ],
  },
]

export function Testimonials() {
  return (
    <section id="testimonials" className="border-t border-line py-24 sm:py-32">
      <div className={container}>
        <SectionHeading eyebrow="From the 2025 room" title={<>Voices from past <em>participants.</em></>}>
          Real reflections from professionals and builders who sat around the table at our previous Wealth Lab
          gathering.
        </SectionHeading>

        <div className="mt-14 grid gap-6 md:grid-cols-2">
          {pastPhotos.map((photo, index) => (
            <Reveal key={photo.src} delay={index * 120}>
              <figure className="overflow-hidden rounded-2xl border border-line bg-card">
                <div className="relative aspect-[4/3] w-full overflow-hidden bg-ink-soft">
                  <Image
                    src={photo.src}
                    alt={photo.alt}
                    fill
                    sizes="(max-width: 768px) 100vw, 50vw"
                    className={`object-cover ${photo.position}`}
                  />
                </div>
                <figcaption className="border-t border-line px-6 py-4 text-xs tracking-wide text-mist">
                  {photo.caption}
                </figcaption>
              </figure>
            </Reveal>
          ))}
        </div>

        <Reveal className="card-surface mt-8 rounded-2xl p-8 sm:p-12">
          <div className="grid gap-8 lg:grid-cols-[1.3fr_1fr] lg:items-end lg:gap-12">
            <div>
              <span aria-hidden className="block font-serif text-5xl leading-none text-gold-deep">
                &ldquo;
              </span>
              <blockquote className="mt-3 font-serif text-2xl leading-snug font-light text-ivory sm:text-3xl">
                {featuredTestimonial.lead}
              </blockquote>
            </div>
            <div className="space-y-4">
              {featuredTestimonial.body.map((paragraph) => (
                <p key={paragraph} className="text-sm leading-relaxed text-mist sm:text-base">
                  {paragraph}
                </p>
              ))}
              <footer className="border-t border-line pt-4">
                <p className="font-serif text-xl text-ivory">{featuredTestimonial.author}</p>
                <p className="text-xs tracking-[0.18em] text-accent-bright uppercase">{featuredTestimonial.role}</p>
              </footer>
            </div>
          </div>
        </Reveal>

        <ul className="mt-8 grid gap-6 md:grid-cols-2">
          {participantTestimonials.map((item, index) => (
            <Reveal
              as="li"
              key={item.author}
              delay={index * 100}
              className="card-surface flex flex-col rounded-2xl p-8 transition-colors duration-300 hover:border-accent-bright"
            >
              <div className="flex-1 space-y-4">
                {item.paragraphs.map((paragraph) => (
                  <p key={paragraph} className="leading-relaxed text-mist">
                    {paragraph}
                  </p>
                ))}

                {item.expectations && (
                  <div className="pt-2">
                    <p className="text-[0.68rem] tracking-[0.22em] text-gold-deep uppercase">
                      Expectations from The Wealth Lab
                    </p>
                    <ul className="mt-3 flex flex-wrap gap-2">
                      {item.expectations.map((expectation) => (
                        <li
                          key={expectation}
                          className="rounded-full border border-line bg-ink-soft px-3 py-1 text-xs text-mist"
                        >
                          {expectation}
                        </li>
                      ))}
                    </ul>
                  </div>
                )}

                {item.note && <p className="text-sm leading-relaxed text-mist/90 italic">{item.note}</p>}
              </div>

              <footer className="mt-8 border-t border-line pt-5">
                <p className="font-serif text-xl text-ivory">{item.author}</p>
                <p className="mt-0.5 text-xs tracking-[0.18em] text-accent-bright uppercase">{item.role}</p>
              </footer>
            </Reveal>
          ))}
        </ul>
      </div>
    </section>
  )
}
