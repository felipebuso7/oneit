"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { Signature } from "./signature";
import { useRouter } from "next/navigation";
import { submitManualCompletion, uploadManualEvidence } from "./actions";

type Material = { id: string; description: string; unit: string };
const fields = [
  ["result", "Resultado do atendimento", 3, 300],
  ["execution", "Descrição da execução", 10, 4000],
  ["cause", "Causa identificada", 0, 800],
  ["solution", "Solução aplicada", 0, 800],
  ["notes", "Observações", 0, 800],
  ["pending", "Pendências", 0, 800],
  ["reason", "Motivo do registro manual", 10, 2000],
] as const;
const control = "w-full min-w-0 rounded-lg border border-slate-300 bg-white p-2";

export function ManualCompletionForm({ ticketId, version, orderId, catalog, author, technician }: {
  ticketId: string; version: number; orderId: string; catalog: Material[]; author: string; technician:string|null;
}) {
  const [items, setItems] = useState<{ id: string; unit: string; quantity: string }[]>([]);
  const [signature,setSignature] = useState("");
  const [photos, setPhotos] = useState<File[]>([]);
  const [previews, setPreviews] = useState<string[]>([]);
  const [review, setReview] = useState<FormData | null>(null);
  const [error, setError] = useState("");
  const [pending, start] = useTransition();
  const locked = useRef(false);
  const uploads = useRef(new Map<File, NonNullable<Awaited<ReturnType<typeof uploadManualEvidence>>>>());
  const router = useRouter();
  useEffect(() => () => previews.forEach(URL.revokeObjectURL), [previews]);
  function replacePhotos(next:File[]) {
    setPhotos(next);
    setPreviews(next.map(file=>URL.createObjectURL(file)));
    setError("");
  }
  async function confirm(form: FormData) {
    if (!review || locked.current || form.get("confirm") !== "on") return;
    locked.current = true;
    review.set("confirmed", "yes");
    setError("");
    start(async () => {
      try {
        const evidence = [];
        for (const photo of photos) {
          let uploaded = uploads.current.get(photo);
          if (!uploaded) {
            const file = new FormData();
            file.set("photo", photo);
            uploaded = (await uploadManualEvidence(orderId, file)) ?? undefined;
            if (!uploaded) {
              setError(`Não foi possível anexar ${photo.name}. O atendimento não foi concluído.`);
              return;
            }
            uploads.current.set(photo, uploaded);
          }
          evidence.push(uploaded);
        }
        review.set("evidence", JSON.stringify(evidence));
        const response = await submitManualCompletion(review);
        if (response.redirectTo) {
          router.push(response.redirectTo);
          return;
        }
        setError(response.error ?? "Não foi possível confirmar a conclusão.");
      } catch {
        setError("Não foi possível confirmar a conclusão. Consulte o chamado antes de tentar novamente.");
      } finally { locked.current = false; }
    });
  }
  return <>
    <form hidden={Boolean(review)} className="space-y-4" onSubmit={(event) => {
      event.preventDefault();
      const data = new FormData(event.currentTarget);
      if (!signature) {setError("Anexe a assinatura ou assine no quadro antes de revisar.");return;}
      data.set("signatureDataUrl",signature);
      data.delete("photos");
      data.set("materials", JSON.stringify(items));
      setError("");
      setReview(data);
    }}>
      <input type="hidden" name="ticketId" value={ticketId} />
      <input type="hidden" name="orderId" value={orderId} />
      <input type="hidden" name="version" value={version} />
      <input type="hidden" name="finalStatus" value="TECHNICALLY_COMPLETED" />
      <p className="text-sm">Responsável pelo registro: {author}</p>
      <p className="text-sm">Situação após o envio: concluído tecnicamente, aguardando validação.</p>
      <h2 className="font-semibold">Atendimento realizado</h2>
      {fields.filter(([, , min])=>min>0).map(([name, label, min, max]) => <label key={name} className="grid gap-1 text-sm">
        {label}{min ? " (mínimo de "+min+" caracteres)" : " (opcional)"}
        <textarea name={name} required={min > 0} minLength={min} maxLength={max} rows={name === "execution" ? 4 : 2} className={control} />
      </label>)}
      <details className="space-y-2">
        <summary className="cursor-pointer text-sm font-medium">Causa, solução, observações e pendências (opcional)</summary>
        {fields.filter(([, , min])=>min===0).map(([name,label,,max])=><label key={name} className="grid gap-1 text-sm">{label}
          <textarea className={control} rows={2} maxLength={max} name={name}/>
        </label>)}
      </details>
      <label className="grid gap-1 text-sm">Data e hora da conclusão (São Paulo)
        <input required type="datetime-local" name="finishedAt" className={control} />
      </label>
      <label className="grid gap-1 text-sm">Necessita retorno?
        <select name="returnRequired" required defaultValue="" className={control}>
          <option value="" disabled>Selecione</option><option value="no">Não</option><option value="yes">Sim</option>
        </select>
      </label>
      <fieldset className="space-y-2">
        <legend className="font-semibold">Materiais utilizados</legend>
        <label className="grid gap-1 text-sm">Adicionar material
          <select value="" className={control} onChange={(event) => {
            const material = catalog.find(({ id }) => id === event.target.value);
            if (material && items.length < 30) setItems([...items, { id: material.id, unit: material.unit, quantity: "1" }]);
          }}>
            <option value="">Selecione um material</option>
            {catalog.filter((material) => !items.some((item) => item.id === material.id)).map((material) =>
              <option key={material.id} value={material.id}>{material.description} ({material.unit})</option>)}
          </select>
        </label>
        {items.map((item) => <div key={item.id} className="flex flex-wrap items-end gap-2 text-sm">
          <label className="grid gap-1">{catalog.find(({ id }) => id === item.id)?.description} · {item.unit}
            <input type="number" required min="0.001" max="100000" step="0.001" value={item.quantity} className={control}
              onChange={(event) => setItems(items.map((entry) => entry.id === item.id ? { ...entry, quantity: event.target.value } : entry))} />
          </label>
          <button type="button" className="oneit-btn oneit-btn--secondary" onClick={() => setItems(items.filter((entry) => entry.id !== item.id))}>Remover</button>
        </div>)}
      </fieldset>
      <label className="grid gap-1 text-sm">Fotos e evidências (até oito imagens de 4 MB)
        <input type="file" name="photos" multiple accept="image/jpeg,image/png,image/webp" onChange={(event) => {
          const selected = [...photos,...Array.from(event.target.files ?? [])];
          event.target.value="";
          const invalid = selected.length > 8 || selected.some((file) => file.size > 4194304 || !["image/jpeg", "image/png", "image/webp"].includes(file.type));
          if (invalid) { setError("Escolha até oito imagens JPEG, PNG ou WebP de até 4 MB.");return; }
          replacePhotos(selected);
        }} />
      </label>
      <Signature technician={technician} onChange={setSignature}/>
      <button className="oneit-btn oneit-btn--primary">Revisar conclusão</button>
    </form>
    {review ? <section className="space-y-4" aria-labelledby="review-title">
      <h2 id="review-title" className="text-lg font-semibold">Revisão da conclusão</h2>
      <dl className="space-y-3 break-words text-sm">
        {fields.map(([name, label]) => <div key={name}><dt className="font-semibold">{label}</dt><dd className="whitespace-pre-wrap">{String(review.get(name) || "Não informado")}</dd></div>)}
        <div><dt className="font-semibold">Assinatura</dt><dd>{review.get("signerRole")==="TECHNICIAN" ? "Técnico: "+technician+" · "+review.get("noCustomerReason") : "Solicitante: "+review.get("signerName")}</dd></div>
        <div><dt className="font-semibold">Responsável</dt><dd>{author}</dd></div>
        <div><dt className="font-semibold">Data e hora (São Paulo)</dt><dd>{String(review.get("finishedAt")).replace("T", " · ")}</dd></div>
        <div><dt className="font-semibold">Situação</dt><dd>Concluído tecnicamente, aguardando validação</dd></div>
        <div><dt className="font-semibold">Necessita retorno?</dt><dd>{review.get("returnRequired") === "yes" ? "Sim" : "Não"}</dd></div>
      </dl>
      <h3 className="font-semibold">Materiais adicionais</h3>
      {items.length ? <ul>{items.map((item) => <li key={item.id}>{catalog.find(({ id }) => id === item.id)?.description} · {item.quantity} {item.unit}</li>)}</ul> : <p>Nenhum material adicional.</p>}
      <form action={confirm} className="space-y-3">
        <label className="flex gap-2 text-sm"><input type="checkbox" name="confirm" required /> Revisei os dados e confirmo o envio para validação.</label>
        <div className="flex flex-wrap gap-2">
          <button type="button" className="oneit-btn oneit-btn--secondary" disabled={pending} onClick={() => setReview(null)}>Editar dados</button>
          <button className="oneit-btn oneit-btn--primary" disabled={pending}>{pending ? "Registrando conclusão…" : "Confirmar conclusão"}</button>
        </div>
      </form>
    </section> : null}
    {photos.length ? <ul aria-label="Prévia das evidências" className="mt-4 grid gap-3 sm:grid-cols-2">
      {photos.map((file, index) => <li key={index} className="break-words text-sm">
        {previews[index] ? <a className="text-sky-900 underline" href={previews[index]} target="_blank" rel="noreferrer">{file.name} · Visualizar</a> : file.name}
        {!review && <button type="button" className="ml-2 underline" onClick={()=>replacePhotos(photos.filter((_,i)=>i!==index))}>Remover foto</button>}
        <p>{author} · {new Date(file.lastModified).toLocaleDateString("pt-BR")} (data do arquivo)</p>
      </li>)}
    </ul> : null}
    {error ? <p role="alert" className="mt-3 text-sm text-red-800">{error}</p> : null}
  </>;
}
