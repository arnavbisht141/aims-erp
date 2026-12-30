import type { Viewer } from "@/server/authz/access";

/** The viewer that server actions see in tests (the viewer module is mocked in tests/setup.ts). */
export const testState: { viewer: Viewer | null } = { viewer: null };

export function actAs(viewer: Viewer | null) {
  testState.viewer = viewer;
}
