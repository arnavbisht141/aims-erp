import { vi } from "vitest";

// Next.js and React Server runtime pieces that don't exist in a plain Node test process.
vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({
  revalidatePath: vi.fn(),
  revalidateTag: vi.fn(),
  updateTag: vi.fn(),
  refresh: vi.fn(),
}));
vi.mock("next/headers", () => ({
  headers: async () => new Headers(),
  cookies: async () => ({ get: () => undefined, set: () => undefined, delete: () => undefined }),
}));

// Actions resolve their viewer from the session. In tests the viewer is whoever `actAs()` set.
vi.mock("@/server/authz/viewer", async () => {
  const access = await import("@/server/authz/access");
  const { testState } = await import("./helpers/state");
  const { UnauthenticatedError } = await import("@/server/errors");
  return {
    ...access,
    getViewer: async () => testState.viewer,
    requireViewer: async () => {
      if (!testState.viewer) throw new Error("redirect:/sign-in");
      return testState.viewer;
    },
    requireActionViewer: async () => {
      if (!testState.viewer) throw new UnauthenticatedError();
      return testState.viewer;
    },
  };
});
