"use client";

import { useActionState, useId, useState } from "react";
import type { ticketStatusOptions } from "@/lib/tickets/manual-transition";

type ActionState = { error: string };
type Props = {
  ticketId: string;
  version: number;
  currentLabel: string;
  options: ReturnType<typeof ticketStatusOptions>;
  action: (previous: ActionState, data: FormData) => Promise<ActionState>;
};

export function TicketStatusForm({ ticketId, version, currentLabel, options, action }: Props) {
  const id = useId();
  const [selected, setSelected] = useState("");
  const [result, submit, pending] = useActionState(action, { error: "" });
  const option = options.find((item) => item.action === selected);

  return (
    <details id="alterar-situacao" className="scroll-mt-5 border-b border-slate-200 py-4">
      <summary className="w-fit cursor-pointer font-semibold text-sky-900">Alterar situação</summary>
      <form action={submit} className="mt-4 grid max-w-lg gap-3 text-sm">
        <input type="hidden" name="ticketId" value={ticketId} />
        <input type="hidden" name="version" value={version} />
        <p>Situação atual: <strong>{currentLabel}</strong></p>
        <label htmlFor={id}>Nova situação</label>
        <select id={id} name="transition" required value={selected} onChange={(event) => setSelected(event.target.value)}
          aria-describedby={option ? id + "-description" : undefined} className="rounded-lg border border-slate-300 p-2">
          <option value="">Selecione a nova situação</option>
          {options.map((item) => <option key={item.action} value={item.action}>{item.label}</option>)}
        </select>
        {option ? <p id={id + "-description"} className="text-slate-600">{option.description}</p> : null}
        {option?.reason ? <label className="grid gap-2">Motivo obrigatório
          <textarea name="reason" required minLength={10} maxLength={2000} className="rounded-lg border border-slate-300 p-2" />
        </label> : null}
        {option?.action === "cancel" ? <label className="flex items-start gap-2">
          <input name="confirmCancellation" type="checkbox" required className="mt-1" /> Confirmo o cancelamento do chamado e das OS vinculadas.
        </label> : null}
        {result.error ? <p role="alert" className="text-red-800">{result.error}</p> : null}
        <button type="submit" disabled={!option || pending} className="oneit-btn oneit-btn--primary w-fit">
          {pending ? "Alterando situação…" : "Confirmar alteração"}
        </button>
      </form>
    </details>
  );
}
