import type { Metadata } from "next";
import { RiderNavigation } from "@/components/rider/navigation";

export const metadata: Metadata = { title: "Navigate" };

export default function Page() {
  return <RiderNavigation />;
}
