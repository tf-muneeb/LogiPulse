import type { Metadata } from "next";
import { JobDetail } from "@/components/rider/job-detail";

export const metadata: Metadata = { title: "Job" };

export default function Page() {
  return <JobDetail />;
}
