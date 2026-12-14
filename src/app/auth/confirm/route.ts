import { type NextRequest, NextResponse } from "next/server";

import { createClient } from "@/lib/supabase/server";

export async function GET(request: NextRequest) {
  const code = request.nextUrl.searchParams.get("code");
  const tokenHash = request.nextUrl.searchParams.get("token_hash");
  const tokenType = request.nextUrl.searchParams.get("type");
  const requestedNext = request.nextUrl.searchParams.get("next");
  const next = requestedNext?.startsWith("/") && !requestedNext.startsWith("//")
    ? requestedNext
    : "/portal";

  if (tokenHash) {
    if (tokenType !== "invite") {
      const fallback = new URL("/login", request.url);
      fallback.searchParams.set("message", "O convite é inválido ou expirou. Solicite um novo acesso ao administrador.");
      return NextResponse.redirect(fallback);
    }
    const supabase = await createClient();
    const { error } = await supabase.auth.verifyOtp({ token_hash: tokenHash, type: "invite" });
    if (error) {
      const fallback = new URL("/login", request.url);
      fallback.searchParams.set("message", "O convite expirou ou é inválido. Solicite um novo acesso ao administrador.");
      return NextResponse.redirect(fallback);
    }
  } else if (code) {
    const supabase = await createClient();
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (error) {
      const fallback = new URL("/forgot-password", request.url);
      fallback.searchParams.set("message", "O link expirou ou é inválido. Solicite uma nova redefinição.");
      return NextResponse.redirect(fallback);
    }
  }

  return NextResponse.redirect(new URL(next, request.url));
}
