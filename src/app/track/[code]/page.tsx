import type { Metadata } from "next";
import { Suspense } from "react";
import { PublicTracker } from "@/components/track/public-tracker";

export const metadata: Metadata = { title: "Track delivery" };

export default async function Page({ params }: { params: Promise<{ code: string }> }) {
  return (
    <Suspense>
      <PublicTracker code={params.then((p) => p.code)} />
    </Suspense>
  );
}
