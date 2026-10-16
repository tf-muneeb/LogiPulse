import type { Metadata } from "next";
import { LegalPage } from "@/components/legal/legal-page";
import { RIDER_SHARE } from "@/lib/domain";
import { SITE } from "@/lib/site";

export const metadata: Metadata = {
  title: "Privacy",
  description: `What ${SITE.name} stores, who can see it and why.`,
  alternates: { canonical: "/privacy" },
};

export default function PrivacyPage() {
  return (
    <LegalPage title="Privacy" updated="15 October 2026">
      <section>
        <h2>What we store</h2>
        <ul>
          <li>Your account: name, email, phone number and a one-way hash of your password (never the password itself).</li>
          <li>Your orders: pickup and drop-off addresses with coordinates, parcel details, the recipient&apos;s name and phone number, notes, fares and the time of each step.</li>
          <li>Chat messages between a customer and their assigned rider.</li>
          <li>For riders: vehicle, plate number, online status and the last position the rider app reported while it was open.</li>
        </ul>
      </section>
      <section>
        <h2>Who can see what</h2>
        <ul>
          <li>Customers see only their own orders.</li>
          <li>Riders browsing open requests see addresses and parcel details, but no phone numbers. A rider sees the recipient&apos;s number only after accepting the job, and never sees the delivery code.</li>
          <li>Chat is visible only to the customer and the assigned rider. The operations team can read it to resolve a problem.</li>
          <li>A tracking link shows the rider&apos;s first name, vehicle, rating and live position, plus the route. It carries a private key, does not show phone numbers or the delivery code, and stops showing the rider&apos;s position once the delivery is finished.</li>
          <li>The public network numbers on our home page are counts and positions rounded to about 100 metres, with no names attached.</li>
        </ul>
      </section>
      <section>
        <h2>Cookies and local storage</h2>
        <p>
          We set one cookie, <code>lp_session</code>, to keep you signed in. It is HttpOnly (page scripts can&apos;t read it) and expires after seven days. Your browser also remembers your
          theme choice and, for riders, the last chosen area. We use no advertising or analytics trackers.
        </p>
      </section>
      <section>
        <h2>Third parties</h2>
        <p>Addresses, maps and road routes come from Google Maps Platform. Address searches and route requests are sent to Google from our servers; the map itself loads in your browser.</p>
      </section>
      <section>
        <h2>Riders&apos; earnings</h2>
        <p>Riders keep {RIDER_SHARE * 100}% of each fare. Earnings are calculated from delivered orders only.</p>
      </section>
      <section>
        <h2>Your choices</h2>
        <p>
          You can sign out at any time, and the operations team can suspend or close an account on request.
          {SITE.contactEmail ? ` Write to ${SITE.contactEmail} for a copy of your data or to have it deleted.` : " Contact the operations team to request a copy of your data or to have it deleted."}
        </p>
      </section>
    </LegalPage>
  );
}
