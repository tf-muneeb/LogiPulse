import type { ReactNode } from "react";
import { SiteFooter } from "@/components/landing/site-footer";
import { SiteHeader } from "@/components/landing/site-header";

/** Shared frame for plain-language policy pages. */
export function LegalPage({ title, updated, children }: { title: string; updated: string; children: ReactNode }) {
  return (
    <>
      <SiteHeader />
      <main id="main" className="mx-auto max-w-[720px] px-4 py-16 sm:px-6">
        <h1 className="text-[34px] font-semibold tracking-[-0.025em] text-ink">{title}</h1>
        <p className="mt-2 text-[13.5px] text-muted">Last updated {updated}</p>
        <div className="mt-10 space-y-8 text-[15px] leading-relaxed text-ink-2 [&_h2]:text-[18px] [&_h2]:font-semibold [&_h2]:tracking-tight [&_h2]:text-ink [&_li]:mt-1.5 [&_p]:mt-3 [&_ul]:mt-3 [&_ul]:list-disc [&_ul]:pl-5">
          {children}
        </div>
      </main>
      <SiteFooter />
    </>
  );
}
