import {
  ArrowRight,
  CheckCircle,
  Lightning,
  MapPinLine,
  Motorcycle,
  NavigationArrow,
  Package,
  ShieldCheck,
  Van,
  Wallet,
} from "@phosphor-icons/react/dist/ssr";
import Link from "next/link";
import type { ReactNode } from "react";
import { buttonStyles } from "@/components/ui/button-styles";
import { cn } from "@/lib/cn";
import { ESCALATION, MAX_ACTIVE_JOBS_PER_RIDER, PICKUP_SLA_MIN, PRICING, RIDER_SHARE } from "@/lib/domain";
import { AREAS } from "@/lib/geo";
import { SITE } from "@/lib/site";
import { FAQ, FaqList } from "./faq";
import { FareEstimator } from "./fare-estimator";
import { HandoverScene, HeroScene, NetworkMap, ProofScene, RiderScene } from "./illustrations";
import { LiveNumbers } from "./live-stats";
import { Reveal } from "./reveal";
import { SiteFooter } from "./site-footer";
import { SiteHeader } from "./site-header";
import { StepBand } from "./step-band";

const pct = (n: number) => Math.round(n * 100);

/** Section title with the small accent mark used throughout the page. */
function Heading({ id, title, intro, center }: { id: string; title: ReactNode; intro?: ReactNode; center?: boolean }) {
  return (
    <div className={cn(center && "mx-auto max-w-[640px] text-center")}>
      <span aria-hidden className={cn("mb-4 flex gap-1.5", center && "justify-center")}>
        <span className="h-1.5 w-8 rounded-full bg-accent" />
        <span className="h-1.5 w-1.5 rounded-full bg-ink" />
      </span>
      <h2 id={id} className="text-[32px] leading-[1.08] font-extrabold tracking-[-0.03em] text-balance text-ink sm:text-[42px]">
        {title}
      </h2>
      {intro && <p className="mt-4 text-[16.5px] leading-relaxed text-pretty text-ink-2">{intro}</p>}
    </div>
  );
}

function Check({ children }: { children: ReactNode }) {
  return (
    <li className="flex gap-3 text-[15px] leading-relaxed text-ink-2">
      <CheckCircle size={20} weight="fill" className="mt-0.5 shrink-0 text-accent-text" aria-hidden />
      <span>{children}</span>
    </li>
  );
}

const HERO_SERVICES = [
  { icon: <Motorcycle size={22} weight="duotone" />, label: "Bike courier" },
  { icon: <Van size={22} weight="duotone" />, label: "Car & van" },
  { icon: <NavigationArrow size={22} weight="duotone" />, label: "Live tracking" },
  { icon: <ShieldCheck size={22} weight="duotone" />, label: "Proof code" },
];

const SERVICES = [
  { icon: <Motorcycle size={28} weight="duotone" />, title: "Bike courier", body: "Documents, keys and shoebox-size parcels up to 8 kg, through traffic, across town." },
  { icon: <Van size={28} weight="duotone" />, title: "Car & van", body: "Bulky and large parcels up to 25 kg, handled by riders with cars and vans." },
  {
    icon: <Lightning size={28} weight="duotone" />,
    title: "Urgent delivery",
    body: `Top of every nearby rider's list, with a ${PICKUP_SLA_MIN.URGENT}-minute pickup target. High priority aims for ${PICKUP_SLA_MIN.HIGH}.`,
  },
  { icon: <MapPinLine size={28} weight="duotone" />, title: "Live tracking link", body: "Follow your rider on the map, and send the recipient a private link to watch too." },
];

const STEPS = [
  { title: "Book in a minute", body: "Pickup, drop-off, parcel size and priority. See the fare before you confirm." },
  { title: "A nearby rider accepts", body: "Your request tops the list of the closest riders. One tap and it's theirs." },
  { title: "Track and chat live", body: "Watch the rider on the map, see the ETA and message them privately." },
  { title: "Hand over with the code", body: "The rider can only finish with the 4-digit code you gave the recipient." },
];

const PRIORITY_CARDS = [
  { key: "NORMAL", label: "Normal" },
  { key: "HIGH", label: "High" },
  { key: "URGENT", label: "Urgent" },
] as const;

function jsonLd() {
  const data = [
    { "@context": "https://schema.org", "@type": "Organization", name: SITE.name, url: SITE.url, description: SITE.description },
    { "@context": "https://schema.org", "@type": "WebSite", name: SITE.name, url: SITE.url },
    {
      "@context": "https://schema.org",
      "@type": "Service",
      serviceType: "Courier and last-mile delivery",
      provider: { "@type": "Organization", name: SITE.name },
      areaServed: { "@type": "City", name: SITE.city },
      description: SITE.description,
    },
    {
      "@context": "https://schema.org",
      "@type": "FAQPage",
      mainEntity: FAQ.map((f) => ({ "@type": "Question", name: f.q, acceptedAnswer: { "@type": "Answer", text: f.a } })),
    },
  ];
  return JSON.stringify(data).replace(/</g, "\\u003c");
}

export function LandingPage() {
  return (
    <>
      <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-50 focus:rounded-[10px] focus:bg-surface focus:px-3 focus:py-2 focus:text-ink focus:shadow-lg">
        Skip to content
      </a>
      <SiteHeader />
      <main id="main">
        {/* Hero */}
        <section aria-labelledby="hero-heading" className="relative overflow-hidden">
          <div aria-hidden className="pointer-events-none absolute top-24 -right-32 h-[440px] w-[440px] rounded-full bg-accent/15 blur-3xl" />
          <div className="relative mx-auto grid max-w-[1200px] items-center gap-10 px-4 pt-10 pb-14 sm:px-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)] lg:pt-16 lg:pb-20">
            <div>
              <p className="inline-flex items-center gap-2 text-[13px] font-bold tracking-wide text-accent-text uppercase">
                <span aria-hidden className="h-0.5 w-6 rounded-full bg-accent-text" /> Same-day courier · {SITE.city}
              </p>
              <h1 id="hero-heading" className="mt-4 text-[44px] leading-[0.98] font-black tracking-[-0.035em] text-ink uppercase sm:text-[60px] lg:text-[68px]">
                We deliver
                <br />
                across {SITE.city}
              </h1>
              <p className="mt-4 text-[17px] font-bold tracking-tight text-ink-2 uppercase sm:text-[19px]">Picked up fast · Tracked live · Handed over safely</p>
              <ul className="mt-7 flex flex-wrap gap-x-6 gap-y-4" aria-label="What we offer">
                {HERO_SERVICES.map((s) => (
                  <li key={s.label} className="flex w-[76px] flex-col items-center gap-2 text-center">
                    <span className="grid h-14 w-14 place-items-center rounded-full bg-ink text-accent-on-ink shadow-md" aria-hidden>
                      {s.icon}
                    </span>
                    <span className="text-[11.5px] leading-tight font-bold tracking-wide text-ink-2 uppercase">{s.label}</span>
                  </li>
                ))}
              </ul>
              <p className="mt-7 max-w-[48ch] text-[16px] leading-relaxed text-ink-2">
                Book a pickup in under a minute, watch the nearest rider accept and follow them on the map. Pay per delivery, cash or wallet, and cancel free before pickup.
              </p>
              <div className="mt-8 flex flex-wrap items-center gap-4">
                <Link href="/signup" className={buttonStyles({ variant: "accent", size: "lg", className: "rounded-full px-7 font-bold" })}>
                  Send a parcel <ArrowRight size={17} weight="bold" />
                </Link>
                <Link href="/login" className="group inline-flex items-center gap-1.5 text-[15px] font-bold text-ink underline decoration-accent decoration-2 underline-offset-[6px]">
                  Try the live demo <ArrowRight size={15} weight="bold" className="transition-transform group-hover:translate-x-0.5" />
                </Link>
              </div>
            </div>
            <div className="relative">
              <HeroScene className="h-auto w-full" />
              <p className="absolute top-[4%] left-0 flex items-center gap-2.5 rounded-full border border-line bg-surface/95 py-2 pr-4 pl-2 text-[13px] font-semibold text-ink shadow-lg backdrop-blur sm:left-[4%]">
                <span className="grid h-8 w-8 place-items-center rounded-full bg-accent text-accent-ink" aria-hidden>
                  <Wallet size={16} weight="bold" />
                </span>
                Pay per delivery · no subscription
              </p>
              <p className="absolute top-[6%] right-0 hidden items-center gap-2 rounded-full border border-line bg-surface/95 px-3.5 py-2 text-[13px] font-semibold text-ink shadow-lg backdrop-blur sm:flex">
                <span className="relative inline-flex h-2 w-2" aria-hidden>
                  <span className="absolute inset-0 animate-ping rounded-full bg-ok opacity-60" />
                  <span className="relative h-2 w-2 rounded-full bg-ok" />
                </span>
                Live tracking on every order
              </p>
            </div>
          </div>
        </section>

        {/* How it works: step band */}
        <section id="how-it-works" aria-labelledby="how-heading" className="scroll-mt-16">
          <h2 id="how-heading" className="sr-only">
            How it works
          </h2>
          <StepBand steps={STEPS} />
        </section>

        {/* Who we are */}
        <section aria-labelledby="who-heading" className="mx-auto grid max-w-[1200px] items-center gap-12 px-4 py-24 sm:px-6 lg:grid-cols-2">
          <Reveal>
            <HandoverScene className="mx-auto h-auto w-full max-w-[520px]" />
          </Reveal>
          <Reveal delay={80}>
            <Heading
              id="who-heading"
              title="Who we are"
              intro={`${SITE.name} is a courier service for ${SITE.city} built around one live system. Customers, riders and our operations team all see the same order, the moment it changes.`}
            />
            <ul className="mt-7 space-y-3.5">
              <Check>Requests reach the riders closest to the pickup first, ranked by distance, urgency and how long they&apos;ve waited.</Check>
              <Check>Operations watch every order across the city and step in before a pickup runs late.</Check>
              <Check>Riders are independent, choose their own jobs and keep {pct(RIDER_SHARE)}% of every fare.</Check>
            </ul>
          </Reveal>
        </section>

        {/* Delivered carefully */}
        <section aria-labelledby="care-heading" className="border-y border-line bg-surface-2/60">
          <div className="mx-auto grid max-w-[1200px] items-center gap-12 px-4 py-24 sm:px-6 lg:grid-cols-2">
            <Reveal className="lg:order-2">
              <ProofScene className="mx-auto h-auto w-full max-w-[520px]" />
            </Reveal>
            <Reveal delay={80} className="lg:order-1">
              <Heading id="care-heading" title="We deliver very carefully" intro="Every parcel ends with proof. Only the person holding your 4-digit code can receive it." />
              <ul className="mt-7 space-y-3.5">
                <Check>The rider can&apos;t mark an order delivered without the code, and never sees it. Repeated wrong guesses lock the order.</Check>
                <Check>Phone numbers stay private until a rider accepts, and chat is only between you and your rider.</Check>
                <Check>If two riders tap Accept together, exactly one gets the job. A double tap never books twice.</Check>
                <Check>If your rider can&apos;t make it, the job goes straight back to nearby riders and you&apos;re told.</Check>
              </ul>
            </Reveal>
          </div>
        </section>

        {/* Services */}
        <section id="services" aria-labelledby="services-heading" className="mx-auto max-w-[1200px] scroll-mt-16 px-4 py-24 sm:px-6">
          <Reveal>
            <Heading id="services-heading" center title="Our services" intro="Pick the size and the speed. We match it with the right rider." />
          </Reveal>
          <div className="mt-12 grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
            {SERVICES.map((s, i) => (
              <Reveal key={s.title} delay={i * 70} className="h-full">
                <article className="group h-full rounded-[24px] border border-line bg-surface p-6 text-center shadow-sm transition-[transform,box-shadow] duration-200 hover:-translate-y-1 hover:shadow-lg">
                  <span className="mx-auto grid h-16 w-16 place-items-center rounded-full bg-accent text-accent-ink transition-transform duration-200 group-hover:scale-105" aria-hidden>
                    {s.icon}
                  </span>
                  <h3 className="mt-5 text-[18px] font-extrabold tracking-tight text-ink">{s.title}</h3>
                  <p className="mt-2 text-[14.5px] leading-relaxed text-ink-2">{s.body}</p>
                </article>
              </Reveal>
            ))}
          </div>
          <Reveal className="mt-8">
            <p className="mx-auto max-w-[60ch] text-center text-[14px] text-muted">
              No rider yet? Waiting requests move up automatically: Normal becomes High after {ESCALATION.normalToHighMin} minutes, High becomes Urgent after {ESCALATION.highToUrgentMin}.
            </p>
          </Reveal>
        </section>

        {/* Network */}
        <section id="network" aria-labelledby="network-heading" className="scroll-mt-16 border-y border-line bg-surface-2/60">
          <div className="mx-auto grid max-w-[1200px] items-center gap-12 px-4 py-24 sm:px-6 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)]">
            <Reveal>
              <NetworkMap className="h-auto w-full rounded-[28px] shadow-md" />
            </Reveal>
            <Reveal delay={80}>
              <Heading id="network-heading" title={<>Our network covers all of {SITE.city}</>} intro="From the port to the airport. Pickup and drop-off can be up to 80 km apart." />
              <ul className="mt-6 flex flex-wrap gap-2" aria-label="Popular areas">
                {AREAS.slice(0, 12).map((a) => (
                  <li key={a.name} className="rounded-full border border-line bg-surface px-3 py-1.5 text-[13px] font-medium text-ink-2">
                    {a.name}
                  </li>
                ))}
              </ul>
              <div className="mt-7">
                <LiveNumbers />
              </div>
            </Reveal>
          </div>
        </section>

        {/* Riders */}
        <section aria-labelledby="riders-heading" className="mx-auto grid max-w-[1200px] items-center gap-12 px-4 py-24 sm:px-6 lg:grid-cols-2">
          <Reveal>
            <Heading id="riders-heading" title={`Ride with ${SITE.name}`} intro="Got a bike, car or van? Pick up deliveries near you, on your own schedule." />
            <ul className="mt-7 space-y-3.5">
              <Check>Keep {pct(RIDER_SHARE)}% of every fare you deliver.</Check>
              <Check>See nearby requests ranked so the best pick is always on top, with the real road route.</Check>
              <Check>Carry up to {MAX_ACTIVE_JOBS_PER_RIDER} deliveries at once. Go online and offline whenever you like.</Check>
            </ul>
            <Link href="/signup?role=rider" className={buttonStyles({ variant: "primary", size: "lg", className: "mt-8 rounded-full px-7 font-bold" })}>
              Become a rider <ArrowRight size={17} weight="bold" />
            </Link>
          </Reveal>
          <Reveal delay={80}>
            <RiderScene className="mx-auto h-auto w-full max-w-[500px]" />
          </Reveal>
        </section>

        {/* Pricing */}
        <section id="pricing" aria-labelledby="pricing-heading" className="scroll-mt-16 border-y border-line bg-surface-2/60">
          <div className="mx-auto grid max-w-[1200px] items-start gap-12 px-4 py-24 sm:px-6 lg:grid-cols-2">
            <Reveal>
              <Heading
                id="pricing-heading"
                title="Simple pricing. Pay per delivery."
                intro="No plans, no subscriptions. The fare comes from the real distance, the parcel size and how fast you need it, and you see it before you book."
              />
              <div className="mt-8 grid grid-cols-3 gap-3">
                {PRIORITY_CARDS.map(({ key, label }) => (
                  <div key={key} className={cn("rounded-[18px] border p-4 text-center", key === "URGENT" ? "border-transparent bg-ink text-bg" : "border-line bg-surface text-ink")}>
                    <p className={cn("text-[13px] font-bold uppercase", key === "URGENT" ? "text-accent-on-ink" : "text-muted")}>{label}</p>
                    <p className="mt-1 text-[24px] font-black tracking-tight">×{PRICING.priority[key]}</p>
                    <p className={cn("mt-1 text-[12px]", key === "URGENT" ? "text-bg/75" : "text-muted")}>pickup in {PICKUP_SLA_MIN[key]} min</p>
                  </div>
                ))}
              </div>
              <p className="mt-5 text-[14px] leading-relaxed text-ink-2">
                Rs {PRICING.base} base + Rs {PRICING.perKm} per road km + a size charge for medium and large parcels, times the priority. Minimum Rs {PRICING.minFare}.
              </p>
            </Reveal>
            <Reveal delay={80}>
              <FareEstimator />
            </Reveal>
          </div>
        </section>

        {/* FAQ */}
        <section id="faq" aria-labelledby="faq-heading" className="mx-auto max-w-[820px] scroll-mt-16 px-4 py-24 sm:px-6">
          <Reveal>
            <Heading id="faq-heading" center title="Questions, answered" />
          </Reveal>
          <Reveal className="mt-10">
            <FaqList />
          </Reveal>
        </section>

        {/* Final CTA */}
        <section aria-labelledby="cta-heading" className="mx-auto max-w-[1200px] px-4 pb-24 sm:px-6">
          <Reveal>
            <div className="relative overflow-hidden rounded-[32px] bg-accent px-6 py-14 sm:px-12">
              <div aria-hidden className="pointer-events-none absolute -right-16 -bottom-24 h-72 w-72 rounded-full bg-accent-ink/10" />
              <div aria-hidden className="pointer-events-none absolute top-8 right-40 h-16 w-16 rounded-full border-[10px] border-accent-ink/10" />
              <div className="relative grid items-center gap-8 lg:grid-cols-[minmax(0,1fr)_auto]">
                <div>
                  <h2 id="cta-heading" className="max-w-[18ch] text-[34px] leading-[1.02] font-black tracking-[-0.03em] text-accent-ink uppercase sm:text-[46px]">
                    Your parcel could be moving in minutes
                  </h2>
                  <p className="mt-4 max-w-[46ch] text-[16px] leading-relaxed text-accent-ink/80">
                    Create an account to book, or explore the customer, rider and operations dashboards with demo data first.
                  </p>
                </div>
                <div className="flex flex-wrap gap-3">
                  <Link href="/signup" className={buttonStyles({ size: "lg", className: "rounded-full border-transparent bg-accent-ink px-7 font-bold text-accent shadow-sm hover:bg-accent-ink/90" })}>
                    <Package size={17} weight="bold" /> Create an account
                  </Link>
                  <Link href="/login" className={buttonStyles({ size: "lg", className: "rounded-full border-2 border-accent-ink/70 bg-transparent px-7 font-bold text-accent-ink shadow-none hover:bg-accent-ink/10" })}>
                    Explore the demo
                  </Link>
                </div>
              </div>
            </div>
          </Reveal>
        </section>
      </main>
      <SiteFooter />
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLd() }} />
    </>
  );
}
