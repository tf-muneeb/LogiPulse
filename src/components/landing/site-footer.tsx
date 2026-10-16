import Link from "next/link";
import { Logo } from "@/components/app/logo";
import { ThemeSwitcher } from "@/components/app/theme-switcher";
import { SITE } from "@/lib/site";
import { SECTIONS } from "./nav";

const COLUMNS: { title: string; links: { href: string; label: string }[] }[] = [
  { title: "Product", links: SECTIONS },
  {
    title: "Get started",
    links: [
      { href: "/signup", label: "Create an account" },
      { href: "/signup?role=rider", label: "Ride with LogiPulse" },
      { href: "/login", label: "Sign in" },
      { href: "/login", label: "Try the demo" },
    ],
  },
  {
    title: "Legal",
    links: [
      { href: "/privacy", label: "Privacy" },
      { href: "/terms", label: "Terms of use" },
    ],
  },
];

export function SiteFooter() {
  return (
    <footer className="border-t border-line bg-surface">
      <div className="mx-auto grid max-w-[1200px] gap-10 px-4 py-12 sm:px-6 md:grid-cols-[minmax(0,1.3fr)_repeat(3,minmax(0,1fr))]">
        <div>
          <Logo />
          <p className="mt-3 max-w-[34ch] text-[13.5px] leading-relaxed text-muted">{SITE.tagline}. One live system for customers, riders and operations.</p>
          {SITE.contactEmail && (
            <p className="mt-4 text-[13.5px] text-ink-2">
              Contact:{" "}
              <a href={`mailto:${SITE.contactEmail}`} className="font-medium text-ink underline decoration-line-strong underline-offset-4 hover:decoration-ink">
                {SITE.contactEmail}
              </a>
            </p>
          )}
        </div>
        {COLUMNS.map((c) => (
          <nav key={c.title} aria-label={c.title}>
            <h2 className="text-[12px] font-semibold tracking-wide text-ink uppercase">{c.title}</h2>
            <ul className="mt-3 space-y-2">
              {c.links.map((l) => (
                <li key={l.label}>
                  <Link href={l.href} className="text-[13.5px] text-muted transition-colors hover:text-ink">
                    {l.label}
                  </Link>
                </li>
              ))}
            </ul>
          </nav>
        ))}
      </div>
      <div className="border-t border-line">
        <div className="mx-auto flex max-w-[1200px] flex-col gap-3 px-4 py-5 text-[12.5px] text-muted sm:flex-row sm:items-center sm:justify-between sm:px-6">
          <p>
            © {SITE.name} · {SITE.credit}
          </p>
          <ThemeSwitcher />
        </div>
      </div>
    </footer>
  );
}
