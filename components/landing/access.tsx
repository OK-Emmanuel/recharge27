import { Mail01Icon, SquareLock02Icon, Ticket01Icon } from "@hugeicons/core-free-icons"
import { Icon } from "@/components/icon"
import { Reveal } from "@/components/reveal"
import { container, SectionHeading } from "@/components/landing/section-heading"

const steps = [
  { icon: Ticket01Icon, title: "Reserve your seat", text: "Choose a ticket and pay securely through Paystack." },
  { icon: Mail01Icon, title: "Hear from us", text: "Once we confirm your seat, we email you directly." },
  { icon: SquareLock02Icon, title: "Get the venue", text: "We tell you, and only you, where to come ahead of the event." },
]

export function Access() {
  return (
    <section id="access" className="border-t border-line py-24 sm:py-32">
      <div className={container}>
        <SectionHeading eyebrow="Access" title={<>Only the room <em>knows the venue.</em></>} align="center">
          Wealth Lab is closed on purpose. We never publish the venue, and we share it only with confirmed participants.
          That way the only people in the room are the ones we've confirmed, and they can speak candidly.
        </SectionHeading>

        <ol className="mx-auto mt-16 grid max-w-5xl gap-6 md:grid-cols-3">
          {steps.map((step, index) => (
            <Reveal as="li" key={step.title} delay={index * 120} className="card-surface relative rounded-xl p-8 text-center">
              <span className="absolute top-4 left-5 font-serif text-sm text-gold-deep">0{index + 1}</span>
              <Icon icon={step.icon} size={32} className="mx-auto text-accent-bright" />
              <h3 className="mt-5 font-serif text-2xl text-ivory">{step.title}</h3>
              <p className="mt-2 text-sm leading-relaxed text-mist">{step.text}</p>
            </Reveal>
          ))}
        </ol>
      </div>
    </section>
  )
}
