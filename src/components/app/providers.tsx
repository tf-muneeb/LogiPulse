"use client";

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useState, type ReactNode } from "react";
import { CheckCircle, Info, Warning, XCircle } from "@phosphor-icons/react";
import { Toaster } from "sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { ApiClientError } from "@/lib/client/api";
import { ThemeSync, useTheme } from "./theme";

export function Providers({ children }: { children: ReactNode }) {
  const [client] = useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: {
            staleTime: 5_000,
            refetchOnWindowFocus: false,
            retry: (count, err) => !(err instanceof ApiClientError && err.status >= 400 && err.status < 500) && count < 2,
          },
        },
      }),
  );
  return (
    <QueryClientProvider client={client}>
      <TooltipProvider>
        <ThemeSync />
        {children}
        <ThemedToaster />
      </TooltipProvider>
    </QueryClientProvider>
  );
}

function ThemedToaster() {
  const { resolved } = useTheme();
  return (
    <Toaster
      theme={resolved}
      position="top-center"
      offset={14}
      gap={8}
      // Errors stay until dismissed-ish: long enough to read a reason and act on it.
      duration={4500}
      closeButton
      icons={{
        success: <CheckCircle size={17} weight="fill" className="text-ok" />,
        error: <XCircle size={17} weight="fill" className="text-urgent" />,
        warning: <Warning size={17} weight="fill" className="text-high" />,
        info: <Info size={17} weight="fill" className="text-info" />,
      }}
      toastOptions={{
        classNames: {
          toast: "!rounded-[12px] !border-line !bg-surface !text-ink !shadow-lg !font-sans",
          description: "!text-muted !font-mono !text-[11.5px]",
          // One accent stripe per variant, so the kind of message reads before the words do.
          success: "!border-l-2 !border-l-ok",
          error: "!border-l-2 !border-l-urgent",
          warning: "!border-l-2 !border-l-high",
          info: "!border-l-2 !border-l-info",
          actionButton: "!bg-ink !text-bg !rounded-[8px] !text-[12px] !font-medium",
          closeButton: "!bg-surface !border-line !text-muted hover:!text-ink",
        },
      }}
    />
  );
}
