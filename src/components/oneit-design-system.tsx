import type { ReactNode } from "react";
export { OneitPageHeader } from "@/components/oneit-page-header";
export { OneitStatusBadge } from "@/components/oneit-status-badge";

export function OneitMetricCard({ label, value, hint, tone = "default" }: { label: string; value: ReactNode; hint?: string; tone?: "default" | "success" | "warning" | "danger" | "info" }) {
  const toneClass = tone === "success" ? "oneit-metric-card--success" : tone === "warning" ? "oneit-metric-card--warning" : tone === "danger" ? "oneit-metric-card--danger" : tone === "info" ? "oneit-metric-card--info" : "";
  return <article className={`oneit-card ${toneClass} p-4`}><p className="text-[11px] font-bold uppercase tracking-[.12em] text-slate-500">{label}</p><p className="mt-2 text-2xl font-bold text-[var(--oneit-brand-950)]">{value}</p>{hint && <p className="mt-1 text-xs text-slate-500">{hint}</p>}</article>;
}

