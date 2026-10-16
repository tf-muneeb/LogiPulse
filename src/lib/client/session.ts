"use client";

import { useQueryClient } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { useCallback } from "react";
import { api } from "./api";

export function useSignOut() {
  const router = useRouter();
  return useCallback(async () => {
    await api("/api/auth/logout", { method: "POST" }).catch(() => {});
    router.replace("/login");
    router.refresh();
  }, [router]);
}

/**
 * Call when a new session starts. The query cache lives in the root layout and survives
 * client-side navigation, so without this the next person to sign in on the same device
 * would briefly see the previous account's name, orders and chats.
 */
export function useStartSession() {
  const router = useRouter();
  const qc = useQueryClient();
  return useCallback(
    (to: string) => {
      qc.clear();
      router.replace(to);
      router.refresh();
    },
    [qc, router],
  );
}
