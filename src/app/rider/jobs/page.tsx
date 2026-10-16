import type { Metadata } from "next";
import { MyJobs } from "@/components/rider/my-jobs";

export const metadata: Metadata = { title: "My jobs" };

export default function Page() {
  return <MyJobs />;
}
