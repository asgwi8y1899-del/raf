import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/api/sync/pull")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const { handlePull } = await import("@/lib/pharmacy/sync.server");
        return handlePull(request);
      },
      OPTIONS: async ({ request }) => {
        const { handleOptions } = await import("@/lib/pharmacy/sync.server");
        return handleOptions(request);
      },
    },
  },
});
