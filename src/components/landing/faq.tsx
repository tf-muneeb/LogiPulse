import { Plus } from "@phosphor-icons/react/dist/ssr";
import { ESCALATION, MAX_ACTIVE_JOBS_PER_RIDER, PRICING, RIDER_SHARE } from "@/lib/domain";

/** Every answer describes what the app actually does; the same list feeds the FAQPage structured data. */
export const FAQ: { q: string; a: string }[] = [
  {
    q: "Where does LogiPulse deliver?",
    a: "Across Karachi. Search any address or pick a popular area; pickup and drop-off can be up to 80 km apart.",
  },
  {
    q: "How is the fare calculated?",
    a: `Rs ${PRICING.base} base, plus Rs ${PRICING.perKm} per road kilometre, plus a size charge for medium and large parcels, multiplied for High (×${PRICING.priority.HIGH}) or Urgent (×${PRICING.priority.URGENT}) priority, with a Rs ${PRICING.minFare} minimum. When requests outnumber free riders a peak-hour surge of up to ×1.8 applies. You see the exact fare before you book and pay cash or wallet on delivery.`,
  },
  {
    q: "What is the delivery code?",
    a: "Every order gets a 4-digit code that only you can see. Share it with the person receiving the parcel: the rider can only mark the order delivered after entering it, and repeated wrong guesses lock the order for a minute.",
  },
  {
    q: "What happens if no rider accepts quickly?",
    a: `Requests that wait get promoted automatically: Normal becomes High after ${ESCALATION.normalToHighMin} minutes and High becomes Urgent after ${ESCALATION.highToUrgentMin}, which moves them up every nearby rider's list. Operations can also raise the priority or assign a rider directly.`,
  },
  {
    q: "Can I cancel an order?",
    a: "Yes, free of charge at any time before the rider picks the parcel up. Your rider is notified instantly. After pickup, only operations can cancel.",
  },
  {
    q: "Can the recipient follow the delivery without an account?",
    a: "Yes. Share the tracking link from your order: it shows the rider's first name and live position, the route and the ETA. It never shows phone numbers or the delivery code, and the rider's position disappears once the delivery is complete.",
  },
  {
    q: "Who can see my phone number?",
    a: "Your rider, once they have accepted your order. Riders browsing open requests see where and what, not who. Chat is private between you and your rider; operations can read it only to help resolve a problem.",
  },
  {
    q: "How does riding with LogiPulse work?",
    a: `Sign up as a rider with your vehicle, go online and pick requests near you, ranked by distance, priority and waiting time. You can carry up to ${MAX_ACTIVE_JOBS_PER_RIDER} deliveries at once and keep ${RIDER_SHARE * 100}% of every fare.`,
  },
  {
    q: "Can I try it before signing up?",
    a: "Yes. The sign-in page has one-click demo accounts for a customer, a rider and the operations team, all on the same live data.",
  },
];

export function FaqList() {
  return (
    <div className="divide-y divide-line rounded-[14px] border border-line bg-surface">
      {FAQ.map((f) => (
        <details key={f.q} className="group px-5 [&_summary::-webkit-details-marker]:hidden">
          <summary className="flex cursor-pointer list-none items-center justify-between gap-4 py-4 text-left text-[15px] font-medium text-ink">
            {f.q}
            <Plus size={16} aria-hidden className="shrink-0 text-muted transition-transform duration-200 group-open:rotate-45" />
          </summary>
          <p className="pb-5 text-[14px] leading-relaxed text-ink-2">{f.a}</p>
        </details>
      ))}
    </div>
  );
}
