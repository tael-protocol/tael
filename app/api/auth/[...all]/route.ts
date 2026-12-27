import { toNextJsHandler } from "better-auth/next-js";
import { auth } from "@/lib/auth/auth";

/** better-auth owns every /api/auth/* route: sign-in, sign-out, session. */
export const { GET, POST } = toNextJsHandler(auth);
