import type { Metadata } from "next";
import { RiderVerification } from "@/components/rider/verification";

export const metadata: Metadata = { title: "Verification" };

export default function Page() {
  return <RiderVerification />;
}
