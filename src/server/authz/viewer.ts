import "server-only";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { cache } from "react";
import { getAuth } from "@/server/auth";
import { UnauthenticatedError } from "@/server/errors";
import type { Viewer } from "./access";
import { loadViewerForMember } from "./load-viewer";

export { can, canAny, assertCan, clientPermissions, type Viewer } from "./access";

/**
 * Session → user → member → tier + permissions, once per request (React cache()).
 * Reads headers, so callers must sit behind a <Suspense> boundary under Cache Components.
 */
export const getViewer = cache(async (): Promise<Viewer | null> => {
  // Read the request first: that marks this render dynamic before anything touches auth config.
  const requestHeaders = await headers();
  const result = await getAuth().api.getSession({ headers: requestHeaders });
  const memberId = (result?.user as { memberId?: string | null } | undefined)?.memberId;
  if (!result || !memberId) return null;
  return loadViewerForMember(result.user.id, memberId);
});

/** For pages: redirect to sign-in when there is no viewer, to onboarding when the profile is unfinished. */
export async function requireViewer(opts: { allowUnonboarded?: boolean } = {}): Promise<Viewer> {
  const v = await getViewer();
  if (!v) redirect("/sign-in");
  if (!v.onboarded && !opts.allowUnonboarded) redirect("/welcome");
  return v;
}

/** For actions: throw instead of redirecting, so the wrapper can return a friendly error. */
export async function requireActionViewer(): Promise<Viewer> {
  const v = await getViewer();
  if (!v) throw new UnauthenticatedError();
  return v;
}
