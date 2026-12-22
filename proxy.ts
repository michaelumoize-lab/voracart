import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

const PROTECTED_ROUTES = [
  "/dashboard",
  "/my-orders",
  "/checkout",
  "/wishlist",
  "/profile",
  "/my-addresses",
  "/cart",
  "/settings",
] as const;

const SELLER_ROUTES = ["/seller"] as const;
const ADMIN_ROUTES = ["/admin"] as const;
const AUTH_ROUTES = ["/auth/sign-in", "/auth/sign-up"] as const;

let maintenanceCache: { enabled: boolean; expiresAt: number } | null = null;

async function isMaintenanceModeEnabled(): Promise<boolean> {
  const now = Date.now();
  if (maintenanceCache && now < maintenanceCache.expiresAt) {
    return maintenanceCache.enabled;
  }

  try {
    const settings = await prisma.systemSettings.findUnique({
      where: { id: 1 },
      select: { maintenanceMode: true },
    });
    const enabled = settings?.maintenanceMode ?? false;
    maintenanceCache = { enabled, expiresAt: now + 15_000 };
    return enabled;
  } catch {
    return false;
  }
}

function matchesRoute(pathname: string, routes: readonly string[]): boolean {
  return routes.some(
    (route) => pathname === route || pathname.startsWith(`${route}/`),
  );
}

export async function proxy(request: NextRequest) {
  const { nextUrl } = request;
  const { pathname, search } = nextUrl;

  let sessionCache:
    | Awaited<ReturnType<typeof auth.api.getSession>>
    | null
    | undefined;

  const getSession = async () => {
    if (sessionCache === undefined) {
      sessionCache = await auth.api.getSession({
        headers: request.headers,
      });
    }
    return sessionCache;
  };

  // Handle Better Auth error endpoint
  if (pathname === "/api/auth/error") {
    const redirectUrl = new URL("/auth/error", request.url);
    const error = nextUrl.searchParams.get("error");
    const description = nextUrl.searchParams.get("error_description");
    if (error) redirectUrl.searchParams.set("error", error);
    if (description) redirectUrl.searchParams.set("error_description", description);
    return NextResponse.redirect(redirectUrl);
  }

  // Enforce Maintenance Mode (allow admins, auth routes, and admin routes)
  const isMaintenanceExempt =
    matchesRoute(pathname, ADMIN_ROUTES) ||
    matchesRoute(pathname, AUTH_ROUTES) ||
    pathname.startsWith("/api/auth") ||
    pathname === "/unauthorized";

  if (!isMaintenanceExempt && (await isMaintenanceModeEnabled())) {
    const session = await getSession();
    if (session?.user?.role !== "admin") {
      if (pathname.startsWith("/api/")) {
        return NextResponse.json(
          {
            success: false,
            message: "Site is currently under maintenance. Please try again later.",
          },
          { status: 503 },
        );
      }
      return new NextResponse(
        "<!doctype html><html><head><title>Maintenance</title></head><body style='font-family:sans-serif;display:flex;min-height:100vh;align-items:center;justify-content:center;text-align:center'><div><h1>We'll be right back</h1><p>VoraCart is currently undergoing scheduled maintenance.</p></div></body></html>",
        {
          status: 503,
          headers: { "Content-Type": "text/html; charset=utf-8" },
        },
      );
    }
  }

  // Redirect authenticated users away from auth pages
  if (matchesRoute(pathname, AUTH_ROUTES)) {
    const session = await getSession();
    if (session) {
      const redirectParam = nextUrl.searchParams.get("redirect") || "/";
      const redirectTo =
        redirectParam.startsWith("/") && !redirectParam.startsWith("//")
          ? redirectParam
          : "/";
      return NextResponse.redirect(new URL(redirectTo, request.url));
    }
    return NextResponse.next();
  }

  // Admin routes
  if (matchesRoute(pathname, ADMIN_ROUTES)) {
    const session = await getSession();
    if (!session) {
      const redirectUrl = new URL("/auth/sign-in", request.url);
      redirectUrl.searchParams.set("redirect", pathname + search);
      return NextResponse.redirect(redirectUrl);
    }
    if (session.user.role !== "admin") {
      return NextResponse.redirect(new URL("/unauthorized", request.url));
    }
    return NextResponse.next();
  }

  // Seller routes
  if (matchesRoute(pathname, SELLER_ROUTES)) {
    const session = await getSession();
    if (!session) {
      const redirectUrl = new URL("/auth/sign-in", request.url);
      redirectUrl.searchParams.set("redirect", pathname + search);
      return NextResponse.redirect(redirectUrl);
    }
    if (session.user.role !== "seller" && session.user.role !== "admin") {
      return NextResponse.redirect(new URL("/unauthorized", request.url));
    }
    return NextResponse.next();
  }

  // Protected buyer/user routes
  if (matchesRoute(pathname, PROTECTED_ROUTES)) {
    const session = await getSession();
    if (!session) {
      const redirectUrl = new URL("/auth/sign-in", request.url);
      redirectUrl.searchParams.set("redirect", pathname + search);
      return NextResponse.redirect(redirectUrl);
    }
  }

  return NextResponse.next();
}

export const config = {
  matcher: [
    "/admin/:path*",
    "/seller/:path*",
    "/settings/:path*",
    "/dashboard/:path*",
    "/my-orders/:path*",
    "/checkout/:path*",
    "/wishlist/:path*",
    "/profile/:path*",
    "/my-addresses/:path*",
    "/cart",
    "/auth/sign-in",
    "/auth/sign-up",
    "/api/auth/error",
  ],
};
