import { Logo } from "./logo";

/** Static frame shown while a dynamic route streams in. Mirrors the shell so nothing jumps. */
export function ShellFallback() {
  return (
    <div className="min-h-dvh lg:grid lg:grid-cols-[248px_minmax(0,1fr)]">
      <aside className="sticky top-0 hidden h-dvh flex-col border-r border-line bg-surface lg:flex">
        <div className="flex h-16 items-center px-5">
          <Logo />
        </div>
        <div className="mx-3 space-y-2">
          <div className="skeleton h-9" />
          <div className="skeleton h-9 w-3/4" />
          <div className="skeleton h-9 w-2/3" />
        </div>
      </aside>
      <div>
        <header className="flex h-14 items-center border-b border-line bg-surface px-4 lg:hidden">
          <Logo />
        </header>
        <div className="mx-auto max-w-[1120px] space-y-4 px-4 py-8 lg:px-10">
          <div className="skeleton h-8 w-64" />
          <div className="skeleton h-40 rounded-[14px]" />
          <div className="skeleton h-64 rounded-[14px]" />
        </div>
      </div>
    </div>
  );
}
