import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { Toaster } from "sonner";
import { AuthProvider } from "./providers/auth";
import { useTheme } from "./providers/theme";

export const queryClient = new QueryClient({ defaultOptions: { queries: { staleTime: 30_000, refetchOnWindowFocus: false, retry: 1 } } });

function ThemedToaster() {
  const { dark } = useTheme();
  return <Toaster theme={dark ? "dark" : "light"} richColors closeButton position="top-right" />;
}

/** Data layer for the real-estate pages (session, CSRF, query cache, toasts) inside the host app. */
export function ReProviders({ children }: { children: ReactNode }) {
  return (
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        {children}
        <ThemedToaster />
      </AuthProvider>
    </QueryClientProvider>
  );
}
