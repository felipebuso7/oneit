"use client";

import { FormEvent, Suspense, useCallback, useEffect, useState } from "react";
import { useSearchParams, useRouter } from "next/navigation";

export function PartnerCodeGate() {
  return <Suspense fallback={<main className="flex min-h-screen items-center justify-center bg-slate-100 p-5"><p role="status" className="text-sm text-slate-600">Carregando acesso do técnico…</p></main>}><PartnerCodeGateForm /></Suspense>;
}

function PartnerCodeGateForm() {
  const params = useSearchParams();
  const router = useRouter();
  const hashParams = typeof window !== "undefined" ? new URLSearchParams(window.location.hash.slice(1)) : null;
  const token = params.get("token") ?? hashParams?.get("token") ?? "";
  const initialCode = params.get("code") ?? hashParams?.get("code") ?? "";
  const code = initialCode.replace(/\D/g, "").slice(0, 6);
  const [notice, setNotice] = useState(initialCode ? "Validando acesso seguro…" : "Link de acesso inválido. Solicite um novo envio ao gestor.");
  const [loading, setLoading] = useState(false);
  const submit = useCallback(async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (loading) return;
    if (!token) { setNotice("Link de acesso inválido. Solicite um novo envio ao gestor."); return; }
    if (!/^\d{6}$/.test(code)) { setNotice("Este link não contém uma autorização válida. Solicite um novo envio ao gestor."); return; }
    setLoading(true);
    try {
      const response = await fetch("/api/field-service/partner/context", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ token, code }) });
      const payload = await response.json().catch(() => ({})) as { code?: string };
      if (!response.ok) {
        setNotice(payload.code === "ACCESS_EXPIRED" ? "Este link expirou. Solicite um novo acesso ao gestor." : payload.code === "ACCESS_LOCKED" ? "Acesso bloqueado após tentativas inválidas. Solicite um novo link." : "Não foi possível autorizar este link. Solicite um novo acesso ao gestor.");
        return;
      }
      sessionStorage.setItem("oneit.partner.access.v1", JSON.stringify({ token, code }));
      router.replace("/field-service/partner");
    } catch { setNotice("Não foi possível validar o link. Verifique sua conexão e tente novamente."); }
    finally { setLoading(false); }
  }, [code, loading, router, token]);

  // O link recebido é uma entrada externa; a validação automática inicia a chamada uma única vez.
  useEffect(() => { if (token && /^\d{6}$/.test(initialCode)) void submit(new Event("submit") as unknown as FormEvent<HTMLFormElement>); }, [initialCode, submit, token]); // eslint-disable-line react-hooks/set-state-in-effect

  return <main className="flex min-h-screen items-center justify-center bg-slate-100 p-5"><section className="w-full max-w-md rounded-2xl border bg-white p-7 shadow-xl shadow-slate-900/10"><p className="text-xs font-semibold tracking-[.16em] text-orange-500">ONEIT · ACESSO DE CAMPO</p><h1 className="mt-2 text-2xl font-semibold">Abrir atendimento</h1><p className="mt-3 text-sm leading-6 text-slate-600">Seu link seguro está sendo validado. Nenhum código adicional é necessário.</p><p aria-live="polite" className="mt-4 rounded-lg bg-slate-50 p-3 text-sm text-slate-600">{notice}</p><p className="mt-4 text-center text-xs text-slate-400">O acesso é individual, revogável e vinculado à OS encaminhada.</p></section></main>;
}
