"use client";

import { useState } from "react";
import { saveFieldServiceTravelReview } from "@/app/(portal)/portal/review/actions";

type Props = { orderId: string; originAddress?: string | null; destinationAddress?: string | null; travelStartedAt?: string | null; checkedInAt?: string | null; oneWayKm?: number | null; routeStatus?: string | null };
const dateTime = (value?: string | null) => value ? new Date(value).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit" }) : "Não registrado";

export function TravelReviewEditor({ orderId, originAddress, destinationAddress, travelStartedAt, checkedInAt, oneWayKm, routeStatus }: Props) {
  const [origin, setOrigin] = useState(originAddress ?? "");
  const [destination, setDestination] = useState(destinationAddress ?? "");
  const [distance, setDistance] = useState(oneWayKm == null ? "" : String(oneWayKm).replace(".", ","));
  const [manual, setManual] = useState(routeStatus === "MANUALLY_CONFIRMED");
  const total = Number(distance.replace(",", "."));
  const validDistance = Number.isFinite(total) && total >= 0;
  return <section aria-label="Deslocamento e localização" className="mt-4 rounded-xl border border-cyan-200 bg-cyan-50 p-4">
    <h4 className="font-semibold text-slate-950">Deslocamento e localização</h4>
    <p className="mt-1 text-xs text-slate-600">Os horários e coordenadas originais permanecem preservados. Edite apenas os dados de validação.</p>
    <form action={saveFieldServiceTravelReview} className="mt-3 grid gap-3 sm:grid-cols-2">
      <input type="hidden" name="serviceOrderId" value={orderId}/><input type="hidden" name="travelStartedAt" value={travelStartedAt ?? ""}/><input type="hidden" name="checkedInAt" value={checkedInAt ?? ""}/>
      <label className="text-sm font-medium">Origem<input name="originAddress" value={origin} onChange={(e) => setOrigin(e.target.value)} className="mt-1 w-full rounded border p-2" placeholder="Endereço da origem"/><span className="text-xs font-normal text-slate-600">{origin ? "Endereço disponível/editável" : "Pendente — informe a origem"}</span></label>
      <label className="text-sm font-medium">Destino / polo<input name="destinationAddress" value={destination} onChange={(e) => setDestination(e.target.value)} className="mt-1 w-full rounded border p-2" placeholder="Endereço do polo"/><span className="text-xs font-normal text-slate-600">{destination ? "Endereço disponível/editável" : "Pendente — informe o destino"}</span></label>
      <div className="text-sm"><strong>Início do deslocamento</strong><p>{dateTime(travelStartedAt)}</p></div><div className="text-sm"><strong>Check-in no polo</strong><p>{dateTime(checkedInAt)}</p></div>
      <label className="text-sm font-medium">Distância rodoviária de ida<input name="oneWayKm" value={distance} onChange={(e) => setDistance(e.target.value)} inputMode="decimal" className="mt-1 w-full rounded border p-2" placeholder="0,3"/><span className="text-xs font-normal">km · {validDistance ? "valor válido" : "Informe um valor igual ou maior que zero"}</span></label>
      <div className="text-sm"><strong>Retorno estimado</strong><p>{validDistance ? `${total.toLocaleString("pt-BR", { minimumFractionDigits: 3 })} km` : "Pendente"}</p><strong>Total estimado</strong><p className={validDistance && total * 2 > 50 ? "font-bold text-red-700" : ""}>{validDistance ? `${(total * 2).toLocaleString("pt-BR", { minimumFractionDigits: 3 })} km` : "Pendente"}</p>{validDistance && total * 2 > 50 ? <p className="font-bold text-red-700">DISTÂNCIA SUPERIOR A 50 KM</p> : null}</div>
      <label className="flex items-center gap-2 text-sm sm:col-span-2"><input type="checkbox" checked={manual} onChange={(e) => setManual(e.target.checked)}/><span>Confirmar distância manualmente</span></label>
      <input type="hidden" name="routeStatus" value={manual ? "MANUALLY_CONFIRMED" : "CALCULATED"}/><input type="hidden" name="routeSource" value={manual ? "MANUAL_CONFIRMATION" : "ROUTING_PROVIDER"}/>
      {manual ? <label className="text-sm font-medium sm:col-span-2">Motivo / fonte da confirmação<input required name="manualReason" className="mt-1 w-full rounded border p-2" minLength={3}/></label> : null}
      <button disabled={!validDistance || !origin || !destination} className="rounded bg-cyan-800 px-3 py-2 text-sm font-semibold text-white disabled:cursor-not-allowed disabled:bg-slate-400 sm:col-span-2">Salvar rascunho do deslocamento</button>
    </form>
  </section>;
}
