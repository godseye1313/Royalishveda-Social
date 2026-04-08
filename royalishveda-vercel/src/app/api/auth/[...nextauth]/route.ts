/**
 * NextAuth.js route handler
 *
 * authOptions is defined in @/lib/auth (shared with API routes
 * that call getServerSession). This file is intentionally minimal.
 *
 * Env vars required (set in Vercel):
 *   GOOGLE_CLIENT_ID
 *   GOOGLE_CLIENT_SECRET
 *   NEXTAUTH_SECRET
 *   NEXTAUTH_URL          — https://royalishveda-vercel.vercel.app
 *   ALLOWED_EMAILS        — comma-separated list, e.g. "sunny@spunkads.com"
 */

import NextAuth from "next-auth";
import { authOptions } from "@/lib/auth";

const handler = NextAuth(authOptions);
export { handler as GET, handler as POST };
