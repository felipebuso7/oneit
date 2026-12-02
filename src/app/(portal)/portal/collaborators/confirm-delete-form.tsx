"use client";

import type { FormEvent } from "react";
import { deleteCollaborator } from "./actions";

export function ConfirmDeleteForm({ action = deleteCollaborator, collaboratorId }: { action?: (formData: FormData) => void | Promise<void>; collaboratorId: string }) {
  function confirm(event: FormEvent<HTMLFormElement>) {
    if (!window.confirm("A exclusão é definitiva e só será permitida sem vínculos. Deseja continuar?")) event.preventDefault();
  }
  return <form action={action} onSubmit={confirm} className="mt-2 space-y-2 rounded border border-rose-200 bg-rose-50 p-2">
    <input type="hidden" name="collaboratorId" value={collaboratorId} />
    <input name="confirmation" required placeholder="Digite EXCLUIR SOLICITANTE" aria-label="Confirmação da exclusão" className="w-full rounded border border-rose-300 bg-white p-2 text-xs" />
    <button type="submit" className="rounded bg-rose-700 px-3 py-2 text-xs font-semibold text-white">EXCLUIR SOLICITANTE</button>
  </form>;
}
