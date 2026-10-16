import type { Metadata } from "next";
import { RequestBoard } from "@/components/rider/request-board";

export const metadata: Metadata = { title: "Nearby requests" };

export default function Page() {
  return <RequestBoard />;
}
