import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/api/sync/push")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const { handlePush } = await import("@/lib/pharmacy/sync.server");
        return handlePush(request);
      },
      OPTIONS: async ({ request }) => {
        const { handleOptions } = await import("@/lib/pharmacy/sync.server");
        return handleOptions(request);
      },
    },
  },
});
