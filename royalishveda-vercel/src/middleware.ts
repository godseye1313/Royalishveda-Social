/**
 * Next.js Middleware — Route Protection
 *
 * Protects /dashboard and all sub-routes.
 * Redirects unauthenticated users to /login.
 */

import { withAuth } from "next-auth/middleware";
import { NextResponse } from "next/server";

export default withAuth(
  function middleware(req) {
    // Allow the request through — auth check is done by withAuth
    return NextResponse.next();
  },
  {
    callbacks: {
      // withAuth calls this to decide if the user is "authorized"
      authorized: ({ token }) => !!token,
    },
    pages: {
      signIn: "/login",
    },
  }
);

export const config = {
  // Protect all app pages — dashboard, analytics, and settings
  matcher: [
    "/dashboard/:path*",
    "/analytics/:path*",
    "/settings/:path*",
  ],
};
