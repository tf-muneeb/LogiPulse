import type { Metadata } from "next";
import { LandingPage } from "@/components/landing/landing-page";
import { SITE } from "@/lib/site";

const title = `${SITE.name}: same-day courier and parcel delivery in Karachi`;

export const metadata: Metadata = {
  title: { absolute: title },
  description: SITE.description,
  alternates: { canonical: "/" },
  keywords: ["courier Karachi", "parcel delivery Karachi", "same-day delivery", "last-mile delivery", "live parcel tracking", "rider app", "delivery dispatch"],
  openGraph: { type: "website", url: "/", siteName: SITE.name, title, description: SITE.description, locale: "en_PK" },
  twitter: { card: "summary_large_image", title, description: SITE.description },
};

export default function Home() {
  return <LandingPage />;
}
