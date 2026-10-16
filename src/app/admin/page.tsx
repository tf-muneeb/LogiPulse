import type { Metadata } from "next";
import { Suspense } from "react";
import { AdminOverview } from "@/components/admin/overview";

export const metadata: Metadata = { title: "Operations" };

export default function Page() {
  return (
    <Suspense>
      <AdminOverview />
    </Suspense>
  );
}
