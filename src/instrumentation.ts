import type { Instrumentation } from "next";

/**
 * Next.js calls this for every uncaught server error (render, route handler, server action, proxy).
 * Server actions wrapped in action() already catch and report their own errors; this covers the rest.
 */
export const onRequestError: Instrumentation.onRequestError = async (err, request, context) => {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  const { reportError } = await import("@/server/services/error-reporting");
  await reportError(err, {
    scope: "request",
    path: request.path,
    method: request.method,
    routeType: context.routeType,
    extra: { routePath: context.routePath },
  });
};
