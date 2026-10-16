import { Suspense } from "react";
import { AppShell } from "@/components/app/shell";
import { ShellFallback } from "@/components/app/shell-fallback";
import { RiderLocationProvider } from "@/components/rider/rider-location";

export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <Suspense fallback={<ShellFallback />}>
      <AppShell role="rider">
        <RiderLocationProvider>{children}</RiderLocationProvider>
      </AppShell>
    </Suspense>
  );
}
