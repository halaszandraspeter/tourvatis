import { NextResponse, type NextRequest } from "next/server";
import { AUTH_COOKIE, ME_COOKIE, isValidAuthToken } from "@/lib/auth-token";

const PUBLIC = ["/belepes"];
const NO_IDENTITY_NEEDED = ["/belepes", "/ki-vagy"];

export async function proxy(request: NextRequest) {
  const { pathname, search } = request.nextUrl;

  const authed = await isValidAuthToken(request.cookies.get(AUTH_COOKIE)?.value);
  if (!authed && !PUBLIC.includes(pathname)) {
    const url = new URL("/belepes", request.url);
    if (pathname !== "/") url.searchParams.set("next", pathname + search);
    return NextResponse.redirect(url);
  }

  if (authed && !request.cookies.get(ME_COOKIE) && !NO_IDENTITY_NEEDED.includes(pathname)) {
    return NextResponse.redirect(new URL("/ki-vagy", request.url));
  }

  return NextResponse.next();
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|.*\\.(?:png|jpg|svg|ico|webmanifest)$).*)"],
};
