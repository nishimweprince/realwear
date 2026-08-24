import "@fontsource/dm-sans/latin-400.css";
import "@fontsource/dm-sans/latin-500.css";
import "@fontsource/dm-sans/latin-600.css";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { StrictMode, Suspense } from "react";
import { createRoot } from "react-dom/client";
import { RouterProvider } from "react-router-dom";
import { router } from "./app/router";
import { AuthProvider } from "./features/auth/auth-provider";
import { DeviceGatewayProvider } from "./features/device-gateway/device-gateway-provider";
import { MessagingProvider } from "./features/messaging/messaging-provider";
import { PlatformAuthProvider } from "./platform/auth/platform-auth-provider";
import "./index.css";

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 20_000,
      retry: 1,
      refetchOnWindowFocus: false,
    },
  },
});

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        <PlatformAuthProvider>
          <DeviceGatewayProvider>
            <MessagingProvider>
              <Suspense
                fallback={
                  <div className="grid min-h-screen place-items-center bg-[#f6f9fb]">
                    <p className="equipment-label text-[#667987]">
                      Loading control plane
                    </p>
                  </div>
                }
              >
                <RouterProvider router={router} />
              </Suspense>
            </MessagingProvider>
          </DeviceGatewayProvider>
        </PlatformAuthProvider>
      </AuthProvider>
    </QueryClientProvider>
  </StrictMode>,
);
