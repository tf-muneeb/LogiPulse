"use client";

import { ChatCircleDots, Checks, PaperPlaneRight } from "@phosphor-icons/react";
import { useQueryClient } from "@tanstack/react-query";
import { AnimatePresence, motion } from "motion/react";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { toast } from "sonner";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/cn";
import { api, errorMessage } from "@/lib/client/api";
import { qk, useMe, useMessages } from "@/lib/client/hooks";
import type { ChatMessage } from "@/lib/client/types";
import { clock } from "@/lib/format";

const QUICK: Record<string, string[]> = {
  customer: ["Where are you now?", "Please call when you arrive", "Gate 2, ask the guard", "Thank you!"],
  rider: ["On my way to pickup", "I've arrived", "Stuck in traffic, 5 more minutes", "Please share the exact location"],
};

// Negative ids mark optimistic messages until the server confirms them.
let tempSeq = 0;

export function ChatPanel({ orderId, counterpart, className, closedReason }: { orderId: number; counterpart?: string | null; className?: string; closedReason?: string }) {
  const { data: me } = useMe();
  const { data, isLoading } = useMessages(orderId);
  const qc = useQueryClient();
  const [text, setText] = useState("");
  const [sending, setSending] = useState(false);
  const scroller = useRef<HTMLDivElement>(null);
  const items = data?.items ?? [];

  useEffect(() => {
    const el = scroller.current;
    if (el) el.scrollTo({ top: el.scrollHeight, behavior: items.length > 1 ? "smooth" : "auto" });
  }, [items.length]);

  async function send(body: string) {
    const trimmed = body.trim();
    if (!trimmed || !me) return;
    setSending(true);
    const temp: ChatMessage = {
      id: -++tempSeq,
      body: trimmed,
      kind: "text",
      senderId: me.id,
      senderName: me.name,
      senderRole: me.role,
      createdAt: new Date().toISOString(),
      readAt: null,
    };
    qc.setQueryData(qk.messages(orderId), (old: typeof data) => (old ? { ...old, items: [...old.items, temp] } : old));
    setText("");
    try {
      await api(`/api/orders/${orderId}/messages`, { method: "POST", json: { body: trimmed } });
    } catch (e) {
      toast.error(errorMessage(e));
      setText(trimmed);
    } finally {
      setSending(false);
      void qc.invalidateQueries({ queryKey: qk.messages(orderId) });
    }
  }

  const submit = (e: FormEvent) => {
    e.preventDefault();
    void send(text);
  };

  const lastMine = [...items].reverse().find((m) => m.senderId === me?.id && m.kind === "text");

  return (
    <div className={cn("flex min-h-0 flex-col", className)}>
      <div className="flex items-center gap-2 border-b border-line px-4 py-3">
        <ChatCircleDots size={18} className="text-muted" />
        <p className="text-sm font-medium text-ink">{counterpart ? `Chat with ${counterpart.split(" ")[0]}` : "Chat"}</p>
      </div>

      <div ref={scroller} className="scroll-thin min-h-0 flex-1 space-y-2 overflow-y-auto px-4 py-4">
        {isLoading ? (
          <div className="space-y-3">
            <Skeleton className="h-9 w-2/3" />
            <Skeleton className="ml-auto h-9 w-1/2" />
          </div>
        ) : items.length === 0 ? (
          <p className="py-8 text-center text-[13px] text-muted">{data?.canSend ? "Say hello. Messages appear instantly on both sides." : closedReason ?? "Chat opens once a rider accepts the order."}</p>
        ) : (
          <AnimatePresence initial={false}>
            {items.map((m) =>
              m.kind === "system" ? (
                <motion.p key={m.id} initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="py-1.5 text-center text-[11.5px] text-faint">
                  {m.body} · {clock(m.createdAt)}
                </motion.p>
              ) : (
                <motion.div
                  key={m.id > 0 ? m.id : m.createdAt}
                  initial={{ opacity: 0, y: 6, scale: 0.98 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  transition={{ type: "spring", stiffness: 420, damping: 32 }}
                  className={cn("flex flex-col", m.senderId === me?.id ? "items-end" : "items-start")}
                >
                  <div
                    className={cn(
                      "max-w-[82%] rounded-[16px] px-3.5 py-2 text-[13.5px] leading-snug",
                      m.senderId === me?.id ? "rounded-br-[6px] bg-ink text-bg" : "rounded-bl-[6px] bg-surface-3 text-ink",
                      m.id < 0 && "opacity-60",
                    )}
                  >
                    {m.body}
                  </div>
                  <span className="mt-1 inline-flex items-center gap-1 px-1 text-[10.5px] text-faint">
                    {clock(m.createdAt)}
                    {m === lastMine && m.readAt && (
                      <>
                        <Checks size={12} className="text-ok" /> Seen
                      </>
                    )}
                  </span>
                </motion.div>
              ),
            )}
          </AnimatePresence>
        )}
      </div>

      {data?.canSend ? (
        <div className="border-t border-line p-3">
          <div className="scroll-thin -mx-1 mb-2 flex gap-1.5 overflow-x-auto px-1 pb-1">
            {(QUICK[me?.role ?? "customer"] ?? []).map((q) => (
              <button key={q} type="button" onClick={() => send(q)} disabled={sending} className="h-7 shrink-0 rounded-full border border-line px-2.5 text-xs text-ink-2 transition-colors hover:border-line-strong hover:bg-surface-2">
                {q}
              </button>
            ))}
          </div>
          <form onSubmit={submit} className="flex items-center gap-2">
            <input
              value={text}
              onChange={(e) => setText(e.target.value)}
              maxLength={1000}
              placeholder="Write a message"
              aria-label="Message"
              className="h-10 min-w-0 flex-1 rounded-[10px] border border-line bg-surface-2 px-3 text-sm text-ink outline-none placeholder:text-faint focus:border-ink/40 focus:bg-surface"
            />
            <button
              type="submit"
              disabled={!text.trim() || sending}
              aria-label="Send"
              className="grid h-10 w-10 shrink-0 place-items-center rounded-[10px] bg-ink text-bg transition-opacity disabled:opacity-30"
            >
              <PaperPlaneRight size={17} weight="fill" />
            </button>
          </form>
        </div>
      ) : (
        items.length > 0 && <p className="border-t border-line px-4 py-3 text-center text-xs text-muted">{closedReason ?? "This conversation is closed."}</p>
      )}
    </div>
  );
}
