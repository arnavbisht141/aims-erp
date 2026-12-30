"use client";
import { createAuthClient } from "better-auth/react";

/** Browser-side Better Auth client: only used to start Google sign-in and to sign out. */
export const authClient = createAuthClient();
