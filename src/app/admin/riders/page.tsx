import type { Metadata } from "next";
import { RidersBoard } from "@/components/admin/people";

export const metadata: Metadata = { title: "Riders" };

export default function Page() {
  return <RidersBoard />;
}
