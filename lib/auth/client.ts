"use client";

import { createAuthClient } from "better-auth/react";

/**
 * Browser-side auth client.
 *
 * No baseURL: better-auth defaults to the current origin, which is what we
 * want. Hardcoding one here would break the moment the app is served from a
 * domain other than the one in the env file — and that failure shows up as a
 * CORS error at sign-in, which is a miserable thing to debug.
 */
export const authClient = createAuthClient();

export const { signIn, signOut, useSession } = authClient;
