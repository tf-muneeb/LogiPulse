import type { Metadata } from "next";
import { SignIn } from "@/components/auth/sign-in";

export const metadata: Metadata = {
  title: "Sign in",
  description: "Sign in to LogiPulse, or explore the customer, rider and operations dashboards with one-click demo accounts.",
  alternates: { canonical: "/login" },
};

export default function LoginPage() {
  return <SignIn />;
}
