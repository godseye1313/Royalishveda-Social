/**
 * NextAuth configuration — shared module
 *
 * Imported by:
 *   - src/app/api/auth/[...nextauth]/route.ts  (the handler)
 *   - any server-side route that calls getServerSession(authOptions)
 *
 * What this adds vs. the original route-only config:
 *   - jwt callback looks up the user's role from the `users` Supabase table
 *     on initial sign-in and stores it in the token (persists for 30 days)
 *   - session callback exposes role on session.user
 *   - signIn callback upserts last_login_at in the users table
 */

import { type NextAuthOptions, type Profile, type Session } from "next-auth";
import { type JWT } from "next-auth/jwt";
import GoogleProvider from "next-auth/providers/google";
import { supabaseAdmin } from "@/lib/supabase";

export const authOptions: NextAuthOptions = {
  providers: [
    GoogleProvider({
      clientId:     process.env.GOOGLE_CLIENT_ID!,
      clientSecret: process.env.GOOGLE_CLIENT_SECRET!,
    }),
  ],

  pages: {
    signIn: "/login",
    error:  "/login",
  },

  callbacks: {
    // ── 1. Allow only known emails ──────────────────────────────────────────
    async signIn({ profile }: { profile?: Profile }) {
      const email = profile?.email?.toLowerCase() ?? "";
      if (!email) return false;

      // Check ALLOWED_EMAILS env var (fast path, no DB hit)
      const allowlist = (process.env.ALLOWED_EMAILS ?? "")
        .split(",")
        .map((e) => e.trim().toLowerCase())
        .filter(Boolean);

      if (allowlist.length === 0) {
        console.warn("[auth] ALLOWED_EMAILS is not set — blocking all sign-ins");
        return false;
      }

      if (!allowlist.includes(email)) {
        console.warn(`[auth] Blocked sign-in from: ${email}`);
        return false;
      }

      // Update last_login_at (non-blocking — don't fail sign-in on error)
      supabaseAdmin
        .from("users")
        .update({ last_login_at: new Date().toISOString() })
        .eq("email", email)
        .then(({ error }) => {
          if (error) console.error("[auth] Failed to update last_login_at:", error.message);
        });

      return true;
    },

    // ── 2. Enrich JWT with role on first sign-in ────────────────────────────
    async jwt({ token, profile }: { token: JWT; profile?: Profile }) {
      // `profile` is only present on the initial sign-in callback
      if (profile?.email) {
        token.email = profile.email;

        const { data, error } = await supabaseAdmin
          .from("users")
          .select("role, is_active")
          .eq("email", profile.email.toLowerCase())
          .maybeSingle();

        if (error) {
          console.error("[auth] Role lookup failed:", error.message);
        }

        // Default to viewer if user not found (shouldn't happen if allowlist matches)
        token.role      = data?.role      ?? "viewer";
        token.is_active = data?.is_active ?? true;
      }
      return token;
    },

    // ── 3. Expose role on session object ────────────────────────────────────
    async session({ session, token }: { session: Session; token: JWT }) {
      if (session.user) {
        (session.user as { id?: string; role?: string; is_active?: boolean }).id        = token.sub;
        (session.user as { id?: string; role?: string; is_active?: boolean }).role      = (token.role as string) ?? "viewer";
        (session.user as { id?: string; role?: string; is_active?: boolean }).is_active = token.is_active as boolean;
      }
      return session;
    },
  },

  session: {
    strategy: "jwt",
    maxAge:   30 * 24 * 60 * 60, // 30 days
  },
};
