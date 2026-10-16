import { Suspense } from "react";
import { AppShell } from "@/components/app/shell";
import { ShellFallback } from "@/components/app/shell-fallback";

export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <Suspense fallback={<ShellFallback />}>
      <AppShell role="customer">{children}</AppShell>
    </Suspense>
  );
}
