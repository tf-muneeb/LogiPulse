"use client";

import { List, X } from "@phosphor-icons/react";
import Link from "next/link";
import { Dialog as D } from "radix-ui";
import { useEffect, useRef, useState } from "react";
import { Logo } from "@/components/app/logo";
import { ThemeSwitcher } from "@/components/app/theme-switcher";
import { buttonStyles } from "@/components/ui/button-styles";
import { SECTIONS } from "./nav";


/** Marketing header: sticky, gains a hairline once the page scrolls; a sheet menu on phones. */
export function SiteHeader() {
  const ref = useRef<HTMLElement>(null);
  const [open, setOpen] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const onScroll = () => (el.dataset.scrolled = String(window.scrollY > 8));
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  return (
    <header
      ref={ref}
      className="sticky top-0 z-40 border-b border-transparent bg-bg/80 backdrop-blur-md transition-colors data-[scrolled=true]:border-line"
    >
      <div className="mx-auto flex h-16 max-w-[1200px] items-center gap-6 px-4 sm:px-6">
        <Link href="/" aria-label="LogiPulse home" className="rounded-[8px]">
          <Logo />
        </Link>
        <nav aria-label="Main" className="hidden lg:block">
          <ul className="flex items-center gap-1">
            {SECTIONS.map((s) => (
              <li key={s.href}>
                <a href={s.href} className="rounded-[8px] px-3 py-2 text-[13.5px] font-medium text-muted transition-colors hover:text-ink">
                  {s.label}
                </a>
              </li>
            ))}
          </ul>
        </nav>
        <div className="ml-auto flex items-center gap-2">
          <ThemeSwitcher className="hidden sm:inline-flex" />
          <Link href="/login" className={buttonStyles({ variant: "ghost", size: "sm", className: "hidden sm:inline-flex" })}>
            Sign in
          </Link>
          <Link href="/signup" className={buttonStyles({ variant: "primary", size: "sm" })}>
            Get started
          </Link>
          <D.Root open={open} onOpenChange={setOpen}>
            <D.Trigger className="grid h-9 w-9 place-items-center rounded-[10px] text-ink-2 hover:bg-surface-3 lg:hidden" aria-label="Open menu">
              <List size={20} />
            </D.Trigger>
            <D.Portal>
              <D.Overlay className="fixed inset-0 z-50 bg-[rgb(8_10_14/0.42)] backdrop-blur-[2px] data-[state=open]:animate-[fade-in_160ms_ease-out]" />
              <D.Content className="fixed inset-x-3 top-3 z-50 rounded-[16px] border border-line bg-surface p-4 shadow-lg outline-none data-[state=open]:animate-[pop-in_180ms_ease-out]">
                <div className="flex items-center justify-between">
                  <D.Title asChild>
                    <span>
                      <Logo />
                    </span>
                  </D.Title>
                  <D.Description className="sr-only">Site navigation</D.Description>
                  <D.Close className="grid h-9 w-9 place-items-center rounded-[10px] text-muted hover:bg-surface-3" aria-label="Close menu">
                    <X size={18} />
                  </D.Close>
                </div>
                <nav aria-label="Mobile" className="mt-3">
                  <ul className="grid">
                    {SECTIONS.map((s) => (
                      <li key={s.href}>
                        <a href={s.href} onClick={() => setOpen(false)} className="block rounded-[10px] px-3 py-3 text-[15px] font-medium text-ink hover:bg-surface-2">
                          {s.label}
                        </a>
                      </li>
                    ))}
                  </ul>
                </nav>
                <div className="mt-3 flex items-center justify-between border-t border-line pt-4">
                  <span className="text-[13px] text-muted">Theme</span>
                  <ThemeSwitcher />
                </div>
                <div className="mt-4 grid grid-cols-2 gap-2">
                  <Link href="/login" className={buttonStyles({ variant: "secondary", size: "lg" })}>
                    Sign in
                  </Link>
                  <Link href="/signup" className={buttonStyles({ variant: "primary", size: "lg" })}>
                    Get started
                  </Link>
                </div>
              </D.Content>
            </D.Portal>
          </D.Root>
        </div>
      </div>
    </header>
  );
}
