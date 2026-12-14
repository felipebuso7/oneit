import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";

import { getPublicEnvironment } from "@/lib/env";
import { isTechnicianOnlyRoleSet } from "@/lib/auth/roles";

export async function proxy(request: NextRequest) {
  const pathname = request.nextUrl.pathname;
  const incomingRequestId = request.headers.get("x-request-id")?.trim();
  const requestId = incomingRequestId && /^[A-Za-z0-9._:-]{1,100}$/.test(incomingRequestId)
    ? incomingRequestId
    : crypto.randomUUID();
  const requestHeaders = new Headers(request.headers);
  requestHeaders.set("x-request-id", requestId);
  const isolatedDemoPreview = process.env.VERCEL_ENV === "preview" && process.env.ONEIT_PREVIEW_MODE === "demo";
  if (process.env.NODE_ENV === "production" && !isolatedDemoPreview &&
      (pathname === "/demo" || pathname.startsWith("/demo/") ||
       pathname === "/api/demo" || pathname.startsWith("/api/demo/"))) {
    return new NextResponse("Not found", { status: 404, headers: { "x-request-id": requestId } });
  }
  const response = NextResponse.next({ request: { headers: requestHeaders } });
  response.headers.set("x-request-id", requestId);

  // Do not make the app unusable before local or remote Supabase is configured.
  if (!process.env.NEXT_PUBLIC_SUPABASE_URL || !process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY) {
    return response;
  }

  const environment = getPublicEnvironment();
  const supabase = createServerClient(
    environment.NEXT_PUBLIC_SUPABASE_URL,
    environment.NEXT_PUBLIC_SUPABASE_ANON_KEY,
    {
      cookies: {
        getAll: () => request.cookies.getAll(),
        setAll: (cookiesToSet) => cookiesToSet.forEach(({ name, value, options }) => response.cookies.set(name, value, options)),
      },
    },
  );

  const { data: authData } = await supabase.auth.getUser();
  const portalRoute = pathname === "/portal" || pathname.startsWith("/portal/");
  const technicianPortalRoute = pathname === "/portal/field" || pathname.startsWith("/portal/field/");
  if (portalRoute && authData.user && !technicianPortalRoute) {
    const { data: roleRows, error: rolesError } = await supabase.from("user_roles").select("role").eq("user_id", authData.user.id);
    if (rolesError) {
      const unavailable = new NextResponse("Não foi possível validar o perfil de acesso. Tente novamente.", { status: 503, headers: { "x-request-id": requestId } });
      response.cookies.getAll().forEach((cookie) => unavailable.cookies.set(cookie));
      return unavailable;
    }
    const roles = (roleRows ?? []).map(({ role }) => role);
    if (isTechnicianOnlyRoleSet(roles)) {
      const redirect = NextResponse.redirect(new URL("/portal/field", request.url), { headers: { "x-request-id": requestId } });
      response.cookies.getAll().forEach((cookie) => redirect.cookies.set(cookie));
      return redirect;
    }
  }
  return response;
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|sw.js|offline.html|offline-app.js|manifest.webmanifest|pwa/icons/).*)"],
};
