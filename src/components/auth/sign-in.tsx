"use client";

import { ArrowRight, ChartLineUp, Motorcycle, Package } from "@phosphor-icons/react";
import Link from "next/link";
import { useLayoutEffect, useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/field";
import { Spinner } from "@/components/ui/spinner";
import { cn } from "@/lib/cn";
import { api, errorMessage } from "@/lib/client/api";
import { useStartSession } from "@/lib/client/session";
import { AuthFrame } from "./auth-frame";

const DEMO = [
  { role: "customer", email: "customer@logipulse.pk", title: "Customer", body: "Send parcels and track them live", icon: Package },
  { role: "rider", email: "rider@logipulse.pk", title: "Rider", body: "Find nearby pickups and deliver", icon: Motorcycle },
  { role: "admin", email: "admin@logipulse.pk", title: "Operations", body: "Run the network and watch priorities", icon: ChartLineUp },
] as const;

export function SignIn() {
  const startSession = useStartSession();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  // Next keeps visited pages alive (React <Activity>) and restores their state. Without this, coming
  // back here after signing out would show every button still disabled from the previous sign-in.
  useLayoutEffect(
    () => () => {
      setBusy(null);
      setError(null);
      setPassword("");
    },
    [],
  );

  async function signIn(e: string, p: string, key: string) {
    setBusy(key);
    setError(null);
    try {
      const res = await api<{ redirect: string }>("/api/auth/login", { method: "POST", json: { email: e, password: p } });
      const next = new URLSearchParams(window.location.search).get("next");
      startSession(next && next.startsWith(res.redirect) ? next : res.redirect);
    } catch (err) {
      setError(errorMessage(err).replace("Please sign in to continue.", "Email or password is incorrect."));
      setBusy(null);
    }
  }

  const onSubmit = (ev: FormEvent) => {
    ev.preventDefault();
    void signIn(email, password, "form");
  };

  return (
    <AuthFrame>
      <h2 className="text-2xl font-semibold tracking-tight text-ink">Sign in</h2>
      <p className="mt-1.5 text-sm text-muted">Pick a dashboard to explore with demo data, or use your account.</p>

      <div className="mt-7 grid gap-2.5">
        {DEMO.map((d) => (
          <button
            key={d.role}
            onClick={() => signIn(d.email, "demo1234", d.role)}
            disabled={!!busy}
            className={cn(
              "group flex items-center gap-3.5 rounded-[14px] border border-line bg-surface p-3.5 text-left shadow-sm transition-all",
              "hover:-translate-y-px hover:border-line-strong hover:shadow-md disabled:opacity-60 disabled:hover:translate-y-0",
              busy === d.role && "border-ink/30",
            )}
          >
            <span className="grid h-10 w-10 shrink-0 place-items-center rounded-[10px] bg-surface-3 text-ink transition-colors group-hover:bg-accent group-hover:text-accent-ink">
              <d.icon size={20} />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block text-[14.5px] font-medium text-ink">{d.title}</span>
              <span className="block truncate text-[13px] text-muted">{d.body}</span>
            </span>
            {busy === d.role ? <Spinner className="text-muted" /> : <ArrowRight size={16} className="text-faint transition-transform group-hover:translate-x-0.5 group-hover:text-ink" />}
          </button>
        ))}
      </div>

      <div className="my-7 flex items-center gap-3 text-xs text-faint">
        <span className="h-px flex-1 bg-line" />
        or with email
        <span className="h-px flex-1 bg-line" />
      </div>

      <form onSubmit={onSubmit} className="grid gap-4" noValidate>
        <Field label="Email" htmlFor="email">
          <Input id="email" type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@company.pk" required />
        </Field>
        <Field label="Password" htmlFor="password">
          <Input id="password" type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} required />
        </Field>
        {error && (
          <p role="alert" className="rounded-[10px] border border-urgent-line bg-urgent-soft px-3 py-2 text-[13px] text-urgent">
            {error}
          </p>
        )}
        <Button type="submit" variant="primary" size="lg" loading={busy === "form"} disabled={!!busy && busy !== "form"}>
          Sign in
        </Button>
      </form>
      <p className="mt-6 text-center text-sm text-muted">
        New to LogiPulse?{" "}
        <Link href="/signup" className="font-medium text-ink underline decoration-line-strong underline-offset-4 hover:decoration-ink">
          Create an account
        </Link>
      </p>
    </AuthFrame>
  );
}
