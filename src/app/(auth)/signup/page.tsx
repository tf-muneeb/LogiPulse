import type { Metadata } from "next";
import { SignUp } from "@/components/auth/sign-up";

export const metadata: Metadata = {
  title: "Create account",
  description: "Create a LogiPulse account to send parcels across Karachi, or join the fleet as a rider.",
  alternates: { canonical: "/signup" },
};

export default function SignupPage() {
  return <SignUp />;
}
