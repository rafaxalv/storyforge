import { getSessionCookie } from "better-auth/cookies";
import { NextResponse, type NextRequest } from "next/server";
import { AUTH_COOKIE_PREFIX, signInPath } from "@/shared/auth";
import { PATH_HEADER } from "@/shared/headers";

/** Paths anyone may open without a session. */
const PUBLIC = [/^\/sign-in(\/|$)/, /^\/goodbye$/, /^\/api\/health$/, /^\/api\/auth\//];

/**
 * First, optimistic layer of page protection: no session cookie → redirect to sign-in with
 * the requested path. A cookie is not proof of a session; the (app) layout and every server
 * action validate it against the database.
 */
export function middleware(request: NextRequest): NextResponse {
  const { pathname, search } = request.nextUrl;
  if (PUBLIC.some((re) => re.test(pathname))) return NextResponse.next();
  if (getSessionCookie(request, { cookiePrefix: AUTH_COOKIE_PREFIX })) {
    // Pass the requested path on, so the (app) layout can send a stale-cookie visitor to
    // sign-in with `next` as well.
    const headers = new Headers(request.headers);
    headers.set(PATH_HEADER, `${pathname}${search}`);
    return NextResponse.next({ request: { headers } });
  }
  // API routes check the session themselves and answer 401; only a browser opening one
  // (a file link in a new tab) is sent to sign-in.
  if (pathname.startsWith("/api/") && !opensAsPage(request)) return NextResponse.next();
  return NextResponse.redirect(new URL(signInPath(`${pathname}${search}`), request.url));
}

/** A top-level page load in a browser (not fetch, XHR or a form post from a page). */
function opensAsPage(request: NextRequest): boolean {
  return request.method === "GET" && (request.headers.get("accept") ?? "").includes("text/html");
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"],
};
