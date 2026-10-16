import type { Metadata } from "next";
import { LegalPage } from "@/components/legal/legal-page";
import { MAX_ACTIVE_JOBS_PER_RIDER, PRICING, RIDER_SHARE } from "@/lib/domain";
import { SITE } from "@/lib/site";

export const metadata: Metadata = {
  title: "Terms of use",
  description: `The rules for sending and delivering parcels with ${SITE.name}.`,
  alternates: { canonical: "/terms" },
};

export default function TermsPage() {
  return (
    <LegalPage title="Terms of use" updated="15 October 2026">
      <section>
        <h2>The service</h2>
        <p>
          {SITE.name} connects people who need a parcel moved within {SITE.city} with independent riders, and gives an operations team the tools to keep deliveries on time.
        </p>
      </section>
      <section>
        <h2>Booking and paying</h2>
        <ul>
          <li>The fare is shown before you confirm and is fixed for that order. It is based on distance, parcel size and priority (minimum Rs {PRICING.minFare}), and can include a peak-hour surge of up to ×1.8, which is also shown first.</li>
          <li>Payment is cash or wallet on delivery.</li>
          <li>You can cancel free of charge until the rider picks the parcel up.</li>
          <li>Describe the parcel honestly and don&apos;t send anything illegal or dangerous. Parcels are limited to 50 kg.</li>
        </ul>
      </section>
      <section>
        <h2>Delivery and the delivery code</h2>
        <p>
          Each order has a 4-digit delivery code. Give it only to the recipient. An order is complete when the rider enters the correct code, which confirms the parcel reached the person
          holding it.
        </p>
      </section>
      <section>
        <h2>Riders</h2>
        <ul>
          <li>Riders choose which requests to accept and may carry up to {MAX_ACTIVE_JOBS_PER_RIDER} deliveries at once.</li>
          <li>A rider can hand a job back before pickup; it returns to other riders and the customer is told.</li>
          <li>Riders keep {RIDER_SHARE * 100}% of the fare of every completed delivery.</li>
        </ul>
      </section>
      <section>
        <h2>Accounts</h2>
        <p>Keep your sign-in details to yourself. Accounts used to abuse the service, riders or customers can be suspended, which stops new bookings, accepting jobs and signing in.</p>
      </section>
    </LegalPage>
  );
}
