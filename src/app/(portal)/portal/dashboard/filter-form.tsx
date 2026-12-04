"use client";

import { useEffect, useRef, useState } from "react";

type Params = { competency?: string; from?: string; to?: string; locationId?: string; regionId?: string; customerId?: string; technicianId?: string; status?: string };
type Option = { id: string; name?: string; full_name?: string };

const monthLabel = (value?: string) => {
  if (!value || !/^\d{4}-\d{2}$/.test(value)) return "Sem competência selecionada";
  const [year, month] = value.split("-").map(Number);
  return new Intl.DateTimeFormat("pt-BR", { month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(Date.UTC(year, month - 1, 1)));
};
const statusLabel = (value: string) => ({ NEW: "Nova", TRIAGE: "Triagem", AWAITING_SCHEDULING: "Aguardando agenda", SCHEDULED: "Agendada", ASSIGNED: "Atribuída", TRAVEL_STARTED: "Deslocamento", ON_SITE: "No local", IN_PROGRESS: "Em atendimento", TECHNICALLY_COMPLETED: "Concluída" } as Record<string, string>)[value] ?? value;

export function FilterForm({ params, customers, technicians, locations, regions }: { params: Params; customers: Option[]; technicians: Option[]; locations: Option[]; regions: Option[] }) {
  const [open, setOpen] = useState(false);
  const [dirty, setDirty] = useState(false);
  const panelRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const activeCount = [params.from, params.to, params.locationId, params.regionId, params.customerId, params.technicianId, params.status].filter(Boolean).length;
  const refreshQuery = new URLSearchParams(Object.entries(params).filter(([, value]) => Boolean(value)) as Array<[string, string]>).toString();
  const close = () => { setOpen(false); setDirty(false); triggerRef.current?.focus(); };
  useEffect(() => {
    if (!open) return;
    panelRef.current?.focus();
    const onKeyDown = (event: KeyboardEvent) => { if (event.key === "Escape") close(); };
    const onPointerDown = (event: PointerEvent) => { const target = event.target as Node; if (!panelRef.current?.contains(target) && !triggerRef.current?.contains(target)) close(); };
    document.addEventListener("keydown", onKeyDown);
    document.addEventListener("pointerdown", onPointerDown);
    return () => { document.removeEventListener("keydown", onKeyDown); document.removeEventListener("pointerdown", onPointerDown); };
  }, [open]);
  return <section className="mt-5 rounded-xl border border-slate-200 bg-white shadow-sm">
    <form method="get" onChange={() => setDirty(true)}>
      <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-5">
        <div className="flex min-w-0 items-center gap-3">
          <label className="flex items-center gap-2 text-sm font-medium text-slate-700" htmlFor="dashboard-competency"><span className="whitespace-nowrap">Competência</span><input id="dashboard-competency" type="month" name="competency" defaultValue={params.competency ?? ""} aria-label="Competência" className="oneit-control h-10 w-[154px] px-2.5 text-sm" /></label>
          <span className="hidden text-sm text-slate-500 sm:inline">{monthLabel(params.competency)}</span>
        </div>
        <div className="flex items-center gap-2">
          {activeCount > 0 ? <span className="rounded-full bg-slate-100 px-2.5 py-1 text-xs font-medium text-slate-600">{activeCount} filtro{activeCount === 1 ? "" : "s"} ativo{activeCount === 1 ? "" : "s"}</span> : null}
          {dirty ? <span className="hidden text-xs text-amber-700 sm:inline">Alterações não aplicadas</span> : null}
          <a className="oneit-button border border-slate-300 bg-white text-slate-700" href={`/portal${refreshQuery ? `?${refreshQuery}` : ""}`} aria-label="Atualizar dashboard">Atualizar</a>
          <button ref={triggerRef} type="button" aria-label="Abrir filtros" aria-expanded={open} aria-controls="dashboard-advanced-filters" onClick={() => setOpen((value) => !value)} className="inline-flex min-h-10 items-center gap-2 rounded-lg border border-slate-300 px-3 text-sm font-medium text-slate-700 transition-colors hover:border-slate-400 hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0b4b78] focus-visible:ring-offset-2"><svg aria-hidden="true" viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="1.8"><path d="M4 6h16M7 12h10m-7 6h4" strokeLinecap="round" /></svg><span className="hidden sm:inline">Filtros</span></button>
        </div>
      </div>
      {open ? <div id="dashboard-advanced-filters" ref={panelRef} tabIndex={-1} className="border-t border-slate-200 bg-slate-50/70 px-4 py-4 outline-none sm:px-5" role="region" aria-label="Filtros avançados">
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <label className="text-sm font-medium text-slate-700">Período inicial<input type="date" name="from" defaultValue={params.from ?? ""} className="oneit-control mt-1 w-full px-3" /></label>
          <label className="text-sm font-medium text-slate-700">Período final<input type="date" name="to" defaultValue={params.to ?? ""} className="oneit-control mt-1 w-full px-3" /></label>
          <label className="text-sm font-medium text-slate-700">Polo<select name="locationId" defaultValue={params.locationId ?? ""} className="oneit-control mt-1 w-full px-3"><option value="">Todos os polos</option>{locations.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
          <label className="text-sm font-medium text-slate-700">Região<select name="regionId" defaultValue={params.regionId ?? ""} className="oneit-control mt-1 w-full px-3"><option value="">Todas as regiões</option>{regions.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
          <label className="text-sm font-medium text-slate-700">Empresa<select name="customerId" defaultValue={params.customerId ?? ""} className="oneit-control mt-1 w-full px-3"><option value="">Todas as empresas</option>{customers.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
          <label className="text-sm font-medium text-slate-700">Técnico<select name="technicianId" defaultValue={params.technicianId ?? ""} className="oneit-control mt-1 w-full px-3"><option value="">Todos os técnicos</option>{technicians.map((item) => <option key={item.id} value={item.id}>{item.full_name}</option>)}</select></label>
          <label className="text-sm font-medium text-slate-700">Status<select name="status" defaultValue={params.status ?? ""} className="oneit-control mt-1 w-full px-3"><option value="">Todos os status</option>{["NEW", "TRIAGE", "AWAITING_SCHEDULING", "SCHEDULED", "ASSIGNED", "TRAVEL_STARTED", "ON_SITE", "IN_PROGRESS", "TECHNICALLY_COMPLETED"].map((item) => <option key={item} value={item}>{statusLabel(item)}</option>)}</select></label>
        </div>
        <div className="mt-4 flex flex-wrap items-center gap-2"><button className="oneit-button bg-[#0b4b78] text-white" type="submit">Aplicar filtros</button><a className="oneit-button border border-slate-300 bg-white text-slate-700" href="/portal">Limpar filtros</a><button type="button" onClick={close} className="oneit-button border border-slate-300 bg-transparent text-slate-700">Fechar</button><p className="basis-full text-xs text-slate-500">O período personalizado prevalece sobre a competência. A data dos gráficos é a abertura do chamado.</p></div>
      </div> : null}
    </form>
  </section>;
}
