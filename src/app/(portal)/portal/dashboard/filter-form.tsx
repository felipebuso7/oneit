"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";

type Params = { competency?: string; from?: string; to?: string; locationId?: string; regionId?: string; customerId?: string; technicianId?: string; status?: string };
type Option = { id: string; name?: string; full_name?: string };

const monthLabel = (value?: string) => {
  if (!value || !/^\d{4}-(0[1-9]|1[0-2])$/.test(value)) return "Todo o período";
  const [year, month] = value.split("-").map(Number);
  return new Intl.DateTimeFormat("pt-BR", { month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(Date.UTC(year, month - 1, 1)));
};
const statusLabel = (value: string) => ({ NEW: "Nova", TRIAGE: "Triagem", AWAITING_SCHEDULING: "Aguardando agenda", SCHEDULED: "Agendada", ASSIGNED: "Atribuída", TRAVEL_STARTED: "Deslocamento", ON_SITE: "No local", IN_PROGRESS: "Em atendimento", TECHNICALLY_COMPLETED: "Concluída" } as Record<string, string>)[value] ?? value;

export function FilterForm({ params, customers, technicians, locations, regions }: { params: Params; customers: Option[]; technicians: Option[]; locations: Option[]; regions: Option[] }) {
  const [open, setOpen] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [periodError, setPeriodError] = useState("");
  const formRef = useRef<HTMLFormElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const activeCount = [params.from, params.to, params.locationId, params.regionId, params.customerId, params.technicianId, params.status].filter(Boolean).length;
  const refreshQuery = new URLSearchParams(Object.entries(params).filter(([, value]) => Boolean(value)) as Array<[string, string]>).toString();
  const close = () => { setOpen(false); triggerRef.current?.focus(); };
  const toggle = (event: React.MouseEvent<HTMLButtonElement>) => {
    if (open) { close(); return; }
    triggerRef.current = event.currentTarget;
    setOpen(true);
  };
  const validatePeriod = (event: FormEvent<HTMLFormElement>) => {
    const data = new FormData(event.currentTarget);
    const from = String(data.get("from") ?? "");
    const to = String(data.get("to") ?? "");
    const error = !from !== !to ? "Informe as duas datas do período." : from && to && from > to ? "A data inicial deve ser anterior ou igual à final." : "";
    if (error) {
      event.preventDefault();
      setOpen(true);
      setPeriodError(error);
    }
  };
  useEffect(() => {
    if (!open) return;
    panelRef.current?.focus();
    const onKeyDown = (event: KeyboardEvent) => { if (event.key === "Escape") close(); };
    const onPointerDown = (event: PointerEvent) => { if (!formRef.current?.contains(event.target as Node)) setOpen(false); };
    document.addEventListener("keydown", onKeyDown);
    document.addEventListener("pointerdown", onPointerDown);
    return () => { document.removeEventListener("keydown", onKeyDown); document.removeEventListener("pointerdown", onPointerDown); };
  }, [open]);
  return <section className="mt-3 rounded-lg border border-slate-200 bg-white">
    <form ref={formRef} method="get" onSubmit={validatePeriod} onChange={() => { setDirty(true); setPeriodError(""); }}>
      <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-1">
        <button type="button" onClick={toggle} aria-expanded={open} aria-controls="dashboard-advanced-filters" className="oneit-button flex-wrap px-2 text-sm text-slate-700">
          <span>Competência</span><span className="font-normal text-slate-600">{monthLabel(params.competency)}</span>
        </button>
        <div className="flex min-w-0 flex-wrap items-center gap-2">
          {activeCount > 0 ? <span className="rounded-full bg-slate-100 px-2.5 py-1 text-xs font-medium text-slate-600">{activeCount} filtro{activeCount === 1 ? "" : "s"} ativo{activeCount === 1 ? "" : "s"}</span> : null}
          {dirty ? <span className="text-xs text-amber-800">Alterações não aplicadas</span> : null}
          <a className="oneit-button oneit-button--secondary" href={`/portal${refreshQuery ? `?${refreshQuery}` : ""}`} aria-label="Atualizar dashboard">Atualizar</a>
          <button type="button" aria-label="Abrir filtros" aria-expanded={open} aria-controls="dashboard-advanced-filters" onClick={toggle} className={`oneit-button oneit-button--secondary px-3 ${activeCount ? "bg-sky-50 text-sky-900" : ""}`}><svg aria-hidden="true" viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="1.8"><path d="M4 6h16M7 12h10m-7 6h4" strokeLinecap="round" /></svg></button>
        </div>
      </div>
      <div hidden={!open} id="dashboard-advanced-filters" ref={panelRef} tabIndex={-1} className="border-t border-slate-200 bg-slate-50/70 p-3" role="region" aria-label="Filtros avançados">
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <label className="text-sm font-medium text-slate-700">Competência<input id="dashboard-competency" type="month" name="competency" defaultValue={params.competency ?? ""} className="oneit-control mt-1 w-full px-3" /></label>
          <label className="text-sm font-medium text-slate-700">Período inicial<input type="date" name="from" defaultValue={params.from ?? ""} className="oneit-control mt-1 w-full px-3" /></label>
          <label className="text-sm font-medium text-slate-700">Período final<input type="date" name="to" defaultValue={params.to ?? ""} className="oneit-control mt-1 w-full px-3" /></label>
          <label className="text-sm font-medium text-slate-700">Polo<select name="locationId" defaultValue={params.locationId ?? ""} className="oneit-control mt-1 w-full px-3"><option value="">Todos os polos</option>{locations.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
          <label className="text-sm font-medium text-slate-700">Região<select name="regionId" defaultValue={params.regionId ?? ""} className="oneit-control mt-1 w-full px-3"><option value="">Todas as regiões</option>{regions.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
          <label className="text-sm font-medium text-slate-700">Empresa<select name="customerId" defaultValue={params.customerId ?? ""} className="oneit-control mt-1 w-full px-3"><option value="">Todas as empresas</option>{customers.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
          <label className="text-sm font-medium text-slate-700">Técnico<select name="technicianId" defaultValue={params.technicianId ?? ""} className="oneit-control mt-1 w-full px-3"><option value="">Todos os técnicos</option>{technicians.map((item) => <option key={item.id} value={item.id}>{item.full_name}</option>)}</select></label>
          <label className="text-sm font-medium text-slate-700">Status<select name="status" defaultValue={params.status ?? ""} className="oneit-control mt-1 w-full px-3"><option value="">Todos os status</option>{["NEW", "TRIAGE", "AWAITING_SCHEDULING", "SCHEDULED", "ASSIGNED", "TRAVEL_STARTED", "ON_SITE", "IN_PROGRESS", "TECHNICALLY_COMPLETED"].map((item) => <option key={item} value={item}>{statusLabel(item)}</option>)}</select></label>
        </div>
        <div className="mt-4 flex flex-wrap items-center gap-2"><button className="oneit-button oneit-button--primary" type="submit">Aplicar filtros</button><a className="oneit-button oneit-button--secondary" href="/portal">Limpar filtros</a><button type="button" onClick={close} className="oneit-button oneit-button--secondary">Fechar</button><p className="basis-full text-xs text-slate-500">O período personalizado prevalece sobre a competência. A data dos gráficos é a abertura do chamado.</p></div>
        {periodError ? <p role="alert" className="mt-2 text-sm text-red-800">{periodError}</p> : null}
      </div>
    </form>
  </section>;
}
