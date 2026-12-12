"use client";
/* eslint-disable @next/next/no-img-element -- prévia local de foto enviada usa data URL no navegador. */

import { PointerEvent, ReactNode, useEffect, useRef, useState } from "react";
import Image from "next/image";
import { confirmsPartnerEvent, partnerTransitions, type PartnerEvent, type PartnerStep } from "@/lib/field-service/partner-journey";

type Evidence = { name: string; storagePath?: string; mime?: "image/jpeg" | "image/png" | "image/webp"; size?: number; dataUrl?: string; signedUrl?: string };
type CatalogMaterial = { id: string; code: string; name: string; unit: string; unitPrice: number };
type UsedMaterial = { lpuItemId: string; code: string; name: string; unit: string; quantity: number; unitPrice: number };
type AccessAttachment = { id?: string; name: string; storagePath: string; mime?: string; size?: number; url?: string };
type Access = { ticket: string; technician: string; expiresAt: string; title?: string; address?: string; scheduledAt?: string | null; contactName?: string | null; contactPhone?: string | null; materials?: Array<{ name: string; quantity: number | string; unit: string }> | null; attachments?: AccessAttachment[] | null; status?: string; accepted?: boolean; travel_started_at?: string | null; checked_in_at?: string | null; checked_out_at?: string | null; draft?: { execution_report?: string | null; evidence?: unknown; customer_signature_name?: string | null; customer_signature_data_url?: string | null } | null };
type ApiAccess = { token: string; code: string };
type ExecutionStep = PartnerStep;
type StepTimes = { travel?: string; arrival?: string; checkout?: string };

type GpsLocation = { latitude: number; longitude: number; accuracy: number; capturedAt: string };

// O técnico informa somente o que foi utilizado. Preços pertencem à etapa de
// conferência/precificação do gestor e nunca devem poluir o atendimento em campo.
function technicianMaterialLabel(item: CatalogMaterial) {
  const value = `${item.code} ${item.name}`.toLocaleLowerCase("pt-BR");
  if (value.includes("patchcord") || value.includes("patch cord")) return "PatchCord";
  if (value.includes("cabo de rede") || value.includes("cabo_rede")) return "Cabo de rede";
  if (value.includes("conector") && (value.includes("rj-45") || value.includes("rj45"))) return "Conector RJ-45";
  if (value.includes("rj-45") || value.includes("rj45")) return "RJ-45";
  if (value.includes("keystone") || value.includes("key stone")) return "KeyStone";
  if (value.includes("canaleta")) return "Canaleta";
  if (value.includes("eletroduto")) return "Eletroduto";
  return item.name;
}

function technicianMaterialUnit(item: CatalogMaterial) {
  const label = technicianMaterialLabel(item);
  if (label === "Cabo de rede") return "m";
  if (label === "Conector RJ-45") return "unidade";
  if (["Canaleta", "Eletroduto"].includes(label)) return "metro";
  return "unidade";
}

const MAX_UPLOAD_BYTES = 3.5 * 1024 * 1024;

async function compressEvidence(file: File): Promise<File> {
  const bitmap = await createImageBitmap(file);
  let maxDimension = 1600;
  let quality = 0.78;
  try {
    for (let attempt = 0; attempt < 4; attempt += 1) {
      const scale = Math.min(1, maxDimension / Math.max(bitmap.width, bitmap.height));
      const canvas = document.createElement("canvas");
      canvas.width = Math.max(1, Math.round(bitmap.width * scale));
      canvas.height = Math.max(1, Math.round(bitmap.height * scale));
      const context = canvas.getContext("2d");
      if (!context) throw new Error("Não foi possível preparar a imagem.");
      context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
      const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", quality));
      if (!blob) throw new Error("Não foi possível preparar a imagem.");
      if (blob.size <= MAX_UPLOAD_BYTES || attempt === 3) {
        return new File([blob], file.name.replace(/\.[^.]+$/, "") + ".jpg", { type: "image/jpeg" });
      }
      maxDimension = Math.round(maxDimension * 0.82);
      quality = Math.max(0.58, quality - 0.06);
    }
  } finally {
    bitmap.close();
  }
  throw new Error("Não foi possível preparar a imagem.");
}

const journeySteps = [
  ["travel", "Deslocamento"],
  ["arrival", "Chegada e início"],
  ["photos", "3 fotos"],
  ["signature", "Assinatura"],
  ["checkout", "Checkout"],
] as const;

function stepFromOrderStatus(status?: string, accepted?: boolean): ExecutionStep {
  if (status === "TRAVELING") return "TRAVELING";
  if (status === "CHECKED_IN") return "CHECKED_IN";
  if (status === "IN_SERVICE") return "SUBMITTED";
  if (status === "COMPLETED" || status === "VALIDATED") return "DONE";
  return status === "DISPATCHED" && accepted ? "ACCEPTED" : "ASSIGNED";
}

export function PartnerExecutionFlow({ access, apiAccess, onLocalComplete }: { access: Access; apiAccess?: ApiAccess | null; onLocalComplete: () => void }) {
  const [step, setStep] = useState<ExecutionStep>(() => stepFromOrderStatus(access.status, access.accepted));
  const [report, setReport] = useState(() => access.draft?.execution_report ?? "");
  const [evidence, setEvidence] = useState<Evidence[]>(() => Array.isArray(access.draft?.evidence) ? access.draft.evidence.filter((item): item is Evidence => Boolean(item && typeof item === "object")) : []);
  const [name, setName] = useState(() => access.draft?.customer_signature_name ?? "");
  const [signature, setSignature] = useState(() => access.draft?.customer_signature_data_url ?? "");
  const [signatureOpen, setSignatureOpen] = useState(false);
  const [signatureReady, setSignatureReady] = useState(false);
  const [materialCatalog, setMaterialCatalog] = useState<CatalogMaterial[]>([]);
  const [usedMaterials, setUsedMaterials] = useState<UsedMaterial[]>([]);
  const [selectedMaterialId, setSelectedMaterialId] = useState("");
  const [materialQuantity, setMaterialQuantity] = useState("1");
  const [materialsReady, setMaterialsReady] = useState(false);
  const [materialsError, setMaterialsError] = useState(false);
  const [materialsErrorCode, setMaterialsErrorCode] = useState<string | null>(null);
  const [materialReload, setMaterialReload] = useState(0);
  const [attachmentUrls, setAttachmentUrls] = useState<Record<string, string>>({});
  const accessToken = apiAccess?.token;
  const accessCode = apiAccess?.code;
  const stepTimes: StepTimes = { travel: access.travel_started_at ?? undefined, arrival: access.checked_in_at ?? undefined, checkout: access.checked_out_at ?? undefined };
  const eventInFlight = useRef(false);
  const [busy, setBusy] = useState(false);
  const [guidedStage, setGuidedStage] = useState<"details" | "report" | "evidence" | "signature" | "materials">("details");
  const [location, setLocation] = useState<GpsLocation | null>(null);
  const [locationStatus, setLocationStatus] = useState<"idle" | "acquiring" | "captured" | "persisted" | "unavailable">("idle");
  const [online, setOnline] = useState(true);
  const [notice, setNotice] = useState(() => {
    const initial = stepFromOrderStatus(access.status, access.accepted);
    if (initial === "ACCEPTED") return "Visita aceita. Inicie o deslocamento quando sair para o atendimento.";
    if (initial === "TRAVELING") return "Deslocamento em andamento. Faça o check-in ao chegar.";
    if (initial === "CHECKED_IN") return "Check-in registrado. Preencha a execução do atendimento.";
    if (initial === "SUBMITTED") return "Atendimento registrado. Faça o checkout para enviar a OS ao gestor.";
    if (initial === "DONE") return "A OS já foi enviada para validação do gestor.";
    return "Confira os dados e aceite a visita para iniciar o atendimento.";
  });
  const canvas = useRef<HTMLCanvasElement | null>(null);
  const drawing = useRef(false);
  const draftHydrated = useRef(false);
  const draftKey = accessCode ? `oneit:field-draft:${access.ticket}:${accessCode}` : null;
  const technicianCatalog = materialCatalog
    .filter((item) => ["RJ-45", "Conector RJ-45", "Cabo de rede", "PatchCord", "KeyStone", "Canaleta", "Eletroduto"].includes(technicianMaterialLabel(item)))
    .map((item) => ({ ...item, name: technicianMaterialLabel(item), unit: technicianMaterialUnit(item) }));

  useEffect(() => {
    const update = () => setOnline(navigator.onLine);
    update();
    window.addEventListener("online", update);
    window.addEventListener("offline", update);
    return () => { window.removeEventListener("online", update); window.removeEventListener("offline", update); };
  }, []);

  // Keep a small, atendimento-scoped recovery copy on the device. It never
  // contains credentials and is removed only after the backend confirms the
  // checkout. This protects mobile forms from reloads and transient failures.
  useEffect(() => {
    if (!draftKey || draftHydrated.current) return;
    const hydrationTimer = window.setTimeout(() => {
      try {
        const raw = window.localStorage.getItem(draftKey);
        if (raw) {
          const draft = JSON.parse(raw) as { report?: string; name?: string; signature?: string; evidence?: Evidence[]; materials?: UsedMaterial[] };
          if (typeof draft.report === "string") setReport((current) => draft.report!.length > current.length ? draft.report! : current);
          if (typeof draft.name === "string") setName((current) => draft.name!.length > current.length ? draft.name! : current);
          if (typeof draft.signature === "string") setSignature((current) => draft.signature!.length > current.length ? draft.signature! : current);
          if (Array.isArray(draft.evidence)) setEvidence((current) => draft.evidence!.length > current.length ? draft.evidence! : current);
          if (Array.isArray(draft.materials)) setUsedMaterials((current) => draft.materials!.length > current.length ? draft.materials! : current);
          setNotice("Rascunho local recuperado. Confirme as informações antes de continuar.");
        }
      } catch { /* storage indisponível/quota cheia não bloqueia o atendimento */ }
      draftHydrated.current = true;
    }, 0);
    return () => window.clearTimeout(hydrationTimer);
  }, [draftKey]);

  useEffect(() => {
    if (!draftKey || !draftHydrated.current) return;
    const timer = window.setTimeout(() => {
      try {
        window.localStorage.setItem(draftKey, JSON.stringify({ version: 1, savedAt: new Date().toISOString(), report, name, signature, evidence, materials: usedMaterials }));
      } catch { /* keep form usable when local quota is unavailable */ }
    }, 500);
    return () => window.clearTimeout(timer);
  }, [draftKey, report, name, signature, evidence, usedMaterials]);

  useEffect(() => {
    if (!accessToken || !accessCode) return;
    let active = true;
    const controller = new AbortController();
    const timeout = window.setTimeout(() => controller.abort(), 8000);
    void fetch("/api/field-service/partner/materials", {
      method: "POST", headers: { "Content-Type": "application/json" },
      signal: controller.signal,
      body: JSON.stringify({ token: accessToken, code: accessCode, action: "LIST" }),
    }).then(async (response) => {
      const payload = await response.json().catch(() => ({})) as { catalog?: CatalogMaterial[]; used?: UsedMaterial[]; code?: string };
      if (!response.ok) throw new Error(payload.code ?? "MATERIAL_SERVICE_UNAVAILABLE");
      return payload;
    }).then((payload) => {
      if (!active) return;
      setMaterialCatalog(Array.isArray(payload.catalog) ? payload.catalog : []);
      setUsedMaterials((Array.isArray(payload.used) ? payload.used : []).map((item) => ({ ...item, quantity: Number(item.quantity), unitPrice: Number(item.unitPrice ?? 0) })));
      setMaterialsReady(true);
    }).catch((error: unknown) => {
      if (active) {
        const code = error instanceof Error ? error.message : "MATERIAL_SERVICE_UNAVAILABLE";
        setMaterialsError(true);
        setMaterialsErrorCode(code);
        setNotice(code === "MATERIAL_SERVICE_NOT_DEPLOYED"
          ? "O catálogo de materiais ainda não está disponível neste ambiente. Avise o gestor para aplicar a atualização do banco."
          : "Não foi possível carregar os materiais. Tente novamente antes de salvar o atendimento.");
      }
    });
    return () => { active = false; controller.abort(); window.clearTimeout(timeout); };
  }, [accessToken, accessCode, materialReload]);

  useEffect(() => {
    if (!accessToken || !accessCode || !access.attachments?.length) return;
    let active = true;
    void Promise.all(access.attachments.map(async (attachment) => {
      const response = await fetch("/api/field-service/partner/attachment", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ token: accessToken, code: accessCode, path: attachment.storagePath }) }).catch(() => null);
      const payload = await response?.json().catch(() => ({})) as { url?: string };
      return payload.url ? [attachment.storagePath, payload.url] as const : null;
    })).then((entries) => { if (active) setAttachmentUrls(Object.fromEntries(entries.filter((entry): entry is readonly [string, string] => Boolean(entry)))); });
    return () => { active = false; };
  }, [accessToken, accessCode, access.attachments]);

  const captureLocation = async (): Promise<GpsLocation | null> => {
    if (!navigator.geolocation) { setLocationStatus("unavailable"); setNotice("Este navegador não disponibiliza localização. Você poderá continuar pela exceção operacional, que ficará pendente de validação."); return null; }
    setLocationStatus("acquiring");
    return new Promise((resolve) => navigator.geolocation.getCurrentPosition(({ coords }) => {
      const captured = { latitude: coords.latitude, longitude: coords.longitude, accuracy: coords.accuracy, capturedAt: new Date().toISOString() };
      if (!Number.isFinite(captured.latitude) || !Number.isFinite(captured.longitude) || captured.accuracy < 0) { setLocationStatus("unavailable"); setNotice("A localização recebida é inválida. Tente novamente."); resolve(null); return; }
      setLocationStatus("captured"); resolve(captured);
    }, (error) => {
      setLocationStatus("unavailable");
      const message = error.code === error.PERMISSION_DENIED ? "Permissão de localização negada. Habilite-a no navegador para registrar o ponto." : error.code === error.TIMEOUT ? "A localização demorou além do limite. Tente novamente em um local com sinal GPS." : "Não foi possível obter a localização. Verifique o GPS e tente novamente.";
      setNotice(`${message} Se continuar sem localização, o evento será registrado para revisão administrativa.`);
      resolve(null);
    }, { enableHighAccuracy: true, timeout: 10000, maximumAge: 0 }));
  };
  const submitEvent = async (event: PartnerEvent) => {
    if (step !== partnerTransitions[event].from || eventInFlight.current) return false;
    if (!apiAccess) return true;
    if (busy) return false;
    if (!online) { setNotice("Sem conexão. Restabeleça a internet para registrar este evento."); return false; }
    eventInFlight.current = true;
    setBusy(true);
    try {
      // Geolocation is required only for the travel start and arrival events.
      // Checkout must never request GPS again: it records the completion time
      // and preserves the previously captured origin/arrival coordinates.
      const capturedLocation = event === "TRAVEL_STARTED" || event === "CHECK_IN" ? await captureLocation() : null;
      if (capturedLocation) setLocation(capturedLocation);
      const evidenceMetadata = evidence.map((item) => ({ name: item.name, storagePath: item.storagePath, mime: item.mime, size: item.size }));
      const response = await fetch("/api/field-service/partner/event", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...apiAccess, event, location: capturedLocation, report: event === "SUBMIT" ? report.trim() : undefined, evidence: event === "SUBMIT" ? evidenceMetadata : undefined, signatureName: name.trim() || undefined, signatureDataUrl: signature || undefined }),
      }).catch(() => null);
      const payload = await response?.json().catch(() => null) as { ok?: boolean; code?: string } | null | undefined;
      if (!response || (response.ok && payload?.ok !== true)) {
        if (event === "SUBMIT" || event === "CHECK_OUT") {
          const recovery = await fetch("/api/field-service/partner/context", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(apiAccess) }).catch(() => null);
          const payload = await recovery?.json().catch(() => ({})) as { context?: { status?: string } } | undefined;
          if (recovery?.ok && confirmsPartnerEvent(event, payload?.context)) return true;
        }
        setNotice("Não foi possível conectar ao servidor. Confira sua conexão e tente novamente."); return false;
      }
      if (response.ok) { if (capturedLocation) setLocationStatus("persisted"); return true; }
      setNotice(`Não foi possível registrar: ${payload?.code ?? "erro de conexão"}.`);
      return false;
    } finally { eventInFlight.current = false; setBusy(false); }
  };
  const move = (event: "TRAVEL_STARTED" | "CHECK_IN" | "CHECK_OUT", next: typeof step, message: string) => {
    void submitEvent(event).then((ok) => { if (ok) { setStep(next); setNotice(message); if (next === "DONE") { try { if (draftKey) window.localStorage.removeItem(draftKey); } catch {} onLocalComplete(); } } });
  };
  const addPhotos = async (files: FileList | null) => {
    if (!files?.length) return;
    const selected = Array.from(files).filter((file) => file.type.startsWith("image/") && file.size <= 12 * 1024 * 1024).slice(0, 8 - evidence.length);
    if (!selected.length) { setNotice("Selecione uma imagem JPG, PNG ou WebP de até 12 MB antes da compressão."); return; }
    if (selected.length < files.length) setNotice("Alguns arquivos foram ignorados. São aceitas até 8 imagens de até 12 MB antes da compressão.");
    let compressed: File[];
    try { compressed = await Promise.all(selected.map(compressEvidence)); } catch { setNotice("Não foi possível preparar uma das imagens. Tente outra foto."); return; }
    if (!apiAccess) {
      const local = await Promise.all(compressed.map((file) => new Promise<Evidence>((resolve, reject) => { const reader = new FileReader(); reader.onload = () => resolve({ name: file.name, mime: "image/jpeg", size: file.size, dataUrl: typeof reader.result === "string" ? reader.result : "" }); reader.onerror = () => reject(reader.error); reader.readAsDataURL(file); })));
      setEvidence((current) => [...current, ...local.filter((item) => item.dataUrl)]);
      return;
    }
    for (const file of compressed) {
      const form = new FormData(); form.set("token", apiAccess.token); form.set("code", apiAccess.code); form.set("file", file);
      const response = await fetch("/api/field-service/partner/upload", { method: "POST", body: form }).catch(() => null);
      const payload = await response?.json().catch(() => ({})) as { evidence?: Evidence; code?: string } | undefined;
      if (!response?.ok || !payload?.evidence?.storagePath) { const message = payload?.code === "EVIDENCE_STORAGE_NOT_CONFIGURED" ? "O armazenamento de fotos ainda não está configurado no servidor. Avise o gestor." : payload?.code === "EVIDENCE_STORAGE_BUCKET_MISSING" ? "O armazenamento de fotos não está disponível. Avise o gestor." : payload?.code === "EVIDENCE_STORAGE_CREDENTIALS_INVALID" ? "A conexão segura do armazenamento precisa ser revisada pelo gestor." : payload?.code === "EVIDENCE_STORAGE_SIZE_REJECTED" ? "A foto ficou acima do limite. Tente uma imagem menor." : payload?.code === "EVIDENCE_STORAGE_UPLOAD_FAILED" ? "O servidor não conseguiu salvar a foto. Tente novamente." : `Não foi possível enviar a foto: ${payload?.code ?? "erro de conexão"}.`; setNotice(message); continue; }
      const preview = await new Promise<string>((resolve) => { const reader = new FileReader(); reader.onload = () => resolve(typeof reader.result === "string" ? reader.result : ""); reader.readAsDataURL(file); });
      setEvidence((current) => [...current, { ...(payload.evidence as Evidence), dataUrl: preview }]);
    }
  };
  const point = (pointer: PointerEvent<HTMLCanvasElement>) => { const item = canvas.current; if (!item) return [0, 0] as const; const rect = item.getBoundingClientRect(); return [(pointer.clientX - rect.left) * (item.width / rect.width), (pointer.clientY - rect.top) * (item.height / rect.height)] as const; };
  const drawStart = (pointer: PointerEvent<HTMLCanvasElement>) => { const item = canvas.current; const context = item?.getContext("2d"); if (!item || !context) return; const [x, y] = point(pointer); drawing.current = true; context.beginPath(); context.moveTo(x, y); item.setPointerCapture(pointer.pointerId); };
  const draw = (pointer: PointerEvent<HTMLCanvasElement>) => { if (!drawing.current) return; const context = canvas.current?.getContext("2d"); if (!context) return; const [x, y] = point(pointer); context.lineWidth = 3; context.lineCap = "round"; context.strokeStyle = "#092f40"; context.lineTo(x, y); context.stroke(); setSignatureReady(true); };
  const clear = () => { const item = canvas.current; const context = item?.getContext("2d"); if (item && context) context.clearRect(0, 0, item.width, item.height); setSignatureReady(false); setSignature(""); };
  const confirmSignature = () => { if (!name.trim()) return setNotice("Informe o nome do responsável pelo aceite."); if (!signatureReady || !canvas.current) return setNotice("Desenhe a assinatura antes de confirmar."); setSignature(canvas.current.toDataURL("image/png")); setSignatureOpen(false); setNotice("Assinatura confirmada e pronta para o RTO."); };
  const addUsedMaterial = () => {
    const item = technicianCatalog.find((material) => material.id === selectedMaterialId);
    const quantity = Number(materialQuantity.replace(",", "."));
    if (!item || !Number.isFinite(quantity) || quantity <= 0 || quantity > 100000 || Math.abs(quantity * 1000 - Math.round(quantity * 1000)) > 0.000001) {
      setNotice("Selecione um material e informe uma quantidade válida com até 3 casas decimais.");
      return;
    }
    if ((usedMaterials.find((material) => material.lpuItemId === item.id)?.quantity ?? 0) + quantity > 100000) {
      setNotice("A quantidade total desse material excede o limite permitido.");
      return;
    }
    setUsedMaterials((current) => {
      const existing = current.find((material) => material.lpuItemId === item.id);
      return existing
        ? current.map((material) => material.lpuItemId === item.id ? { ...material, quantity: Number((material.quantity + quantity).toFixed(3)) } : material)
        : [...current, { lpuItemId: item.id, code: item.code, name: item.name, unit: item.unit, quantity, unitPrice: item.unitPrice }];
    });
    setSelectedMaterialId("");
    setMaterialQuantity("1");
  };
  const save = async () => {
    if (report.trim().length < 10) return setNotice("Descreva o atendimento com pelo menos 10 caracteres antes de salvar.");
    if (evidence.length < 3) return setNotice(`Adicione 3 fotos de evidência antes de salvar. Faltam ${3 - evidence.length}.`);
    if (!name.trim() || !signature) return setNotice("Colete e confirme a assinatura do responsável.");
    if (apiAccess) {
      // Materiais são opcionais. Uma indisponibilidade temporária do catálogo
      // não pode impedir o técnico de registrar o atendimento e liberar o checkout.
      if (materialsError) setNotice("Catálogo indisponível. O atendimento será salvo sem materiais; o gestor poderá complementar depois.");
      setBusy(true);
      try {
        if (materialsReady) {
          const response = await fetch("/api/field-service/partner/materials", {
            method: "POST", headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ ...apiAccess, action: "SAVE", items: usedMaterials.map((item) => ({ lpuItemId: item.lpuItemId, quantity: item.quantity })) }),
          }).catch(() => null);
          if (!response?.ok) {
            const payload = await response?.json().catch(() => ({})) as { code?: string } | undefined;
            setNotice(payload?.code === "MATERIAL_SERVICE_NOT_DEPLOYED"
              ? "Catálogo indisponível. O atendimento será salvo sem materiais; o gestor poderá complementar depois."
              : `Não foi possível salvar os materiais: ${payload?.code ?? "erro de conexão"}.`);
            return;
          }
        }
      } finally { setBusy(false); }
    }
    const ok = await submitEvent("SUBMIT");
    if (ok) { setStep("SUBMITTED"); setNotice("Atendimento registrado. Faça o checkout para enviar a OS ao gestor."); }
  };
  const stage = step === "ASSIGNED" ? "Etapa 1 de 5 · aceitar visita" : step === "ACCEPTED" ? "Etapa 2 de 5 · iniciar deslocamento" : step === "TRAVELING" ? "Etapa 3 de 5 · confirmar chegada" : step === "CHECKED_IN" ? "Etapa 4 de 5 · registrar execução" : step === "SUBMITTED" ? "Etapa 5 de 5 · fazer checkout" : "OS enviada para validação do gestor";
  const pendingItems = [
    report.trim().length < 10 ? "Relatório com pelo menos 10 caracteres" : null,
    evidence.length < 3 ? `Adicionar ${3 - evidence.length} foto(s)` : null,
    !name.trim() ? "Nome do responsável pela assinatura" : null,
    !signature ? "Assinatura do responsável" : null,
  ].filter((item): item is string => Boolean(item));
  const completed = (key: typeof journeySteps[number][0]) => key === "travel" ? ["TRAVELING", "CHECKED_IN", "SUBMITTED", "DONE"].includes(step) : key === "arrival" ? ["CHECKED_IN", "SUBMITTED", "DONE"].includes(step) : key === "photos" ? evidence.length >= 3 : key === "signature" ? Boolean(signature) : step === "DONE";
  const guidedStages = [
    ["details", "Detalhes"], ["report", "Relato"], ["evidence", "Evidências"], ["signature", "Assinatura"], ["materials", "Materiais"],
  ] as const;
  const stageIndex = guidedStages.findIndex(([key]) => key === guidedStage);
  const stageComplete = guidedStage === "report" ? report.trim().length >= 10
    : guidedStage === "evidence" ? evidence.length >= 3
      : guidedStage === "signature" ? Boolean(name.trim() && signature) : true;
  const nextStage = guidedStages[stageIndex + 1];
  const previousStage = guidedStages[stageIndex - 1];
  const timeline = <section aria-label="Jornada do atendimento" className="rounded-xl border border-slate-200 bg-white p-4"><p className="text-xs font-bold uppercase tracking-[.14em] text-slate-500">Jornada do atendimento</p><ol className="mt-4 grid grid-cols-5 gap-1">{journeySteps.map(([key, label], index) => { const done = completed(key); const time = key === "travel" ? stepTimes.travel : key === "arrival" ? stepTimes.arrival : key === "checkout" ? stepTimes.checkout : undefined; return <li key={key} className="relative text-center"><div className={`mx-auto grid h-8 w-8 place-items-center rounded-full text-xs font-bold ${done ? "bg-emerald-600 text-white" : "bg-slate-200 text-slate-500"}`} aria-label={done ? `${label} concluído` : `${label} pendente`}>{done ? "✓" : index + 1}</div><p className={`mt-2 text-xs font-semibold leading-tight ${done ? "text-emerald-800" : "text-slate-600"}`}>{label}</p>{time ? <p className="mt-1 text-[11px] text-slate-500">{new Date(time).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })}</p> : null}</li>; })}</ol></section>;

  const contactLabel = [access.contactName, access.contactPhone].filter(Boolean).join(" · ") || "Não informado";
  const materialsLabel = access.materials?.length ? access.materials.map((item) => `${item.name} · ${item.quantity} ${item.unit}`).join(", ") : "Não informado";
  const evidenceGallery = evidence.length > 0 ? <div className="mt-4" aria-label="Fotos anexadas"><p className="mb-2 text-xs font-semibold text-slate-600">Fotos anexadas ({evidence.length})</p><div className="grid grid-cols-3 gap-2">{evidence.map((item, index) => <div key={`${item.storagePath ?? item.name}-${index}`} className="aspect-square overflow-hidden rounded-lg border border-slate-200 bg-slate-100">{item.dataUrl || item.signedUrl ? <img src={item.dataUrl ?? item.signedUrl} alt={`Evidência ${index + 1}`} className="h-full w-full object-cover" /> : <div className="grid h-full place-items-center p-2 text-center text-[10px] text-slate-500">Foto enviada</div>}</div>)}</div></div> : null;
  const requesterGallery = access.attachments?.length ? <div className="mt-5 border-t border-slate-200 pt-4"><h3 className="text-sm font-bold text-slate-800">Fotos enviadas pelo solicitante</h3><div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-3">{access.attachments.map((attachment) => attachmentUrls[attachment.storagePath] ? <a key={attachment.storagePath} href={attachmentUrls[attachment.storagePath]} target="_blank" rel="noreferrer" className="overflow-hidden rounded-lg border border-slate-200 bg-slate-50"><img src={attachmentUrls[attachment.storagePath]} alt={attachment.name} className="h-28 w-full object-cover" /><span className="block truncate px-2 py-1 text-xs text-slate-600">{attachment.name}</span></a> : <div key={attachment.storagePath} className="h-28 rounded-lg bg-slate-100" role="status" aria-label={`Carregando ${attachment.name}`} />)}</div></div> : null;
  const visitSummary = <section aria-labelledby="ticket-details-title" className="rounded-xl border border-slate-200 bg-white p-4"><div className="rounded-lg bg-[#092f40] px-3 py-2.5"><h2 id="ticket-details-title" className="text-sm font-bold uppercase tracking-wide text-white">Detalhes do chamado</h2></div><dl className="mt-4 grid gap-3 text-sm"><div><dt className="font-bold text-slate-800">Descrição do serviço</dt><dd className="mt-1 text-slate-700">{access.title ?? "Não informado"}</dd></div><div><dt className="font-bold text-slate-800">Local</dt><dd className="mt-1 text-slate-700">{access.address ?? "Não informado"}</dd></div><div className="grid gap-3 sm:grid-cols-2"><div><dt className="font-bold text-slate-800">Data e horário agendados</dt><dd className="mt-1 text-slate-700">{access.scheduledAt ? new Date(access.scheduledAt).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo" }) : "A combinar"}</dd></div><div><dt className="font-bold text-slate-800">Contato no local</dt><dd className="mt-1 text-slate-700">{contactLabel}</dd></div></div><div><dt className="font-bold text-slate-800">Materiais estimados</dt><dd className="mt-1 text-slate-700">{materialsLabel}</dd></div></dl>{requesterGallery}{access.address && <a href={`https://waze.com/ul?q=${encodeURIComponent(access.address)}`} target="_blank" rel="noreferrer" className="mt-4 inline-block text-sm font-semibold text-cyan-800 underline">Abrir rota no Waze ↗</a>}{evidenceGallery}</section>;
  const viewportRef = useRef<HTMLElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const viewport = window.visualViewport;
    if (!viewport) return;
    const update = () => viewportRef.current?.style.setProperty("--field-visible-height", `${viewport.height}px`);
    update();
    viewport.addEventListener("resize", update);
    return () => viewport.removeEventListener("resize", update);
  }, []);
  useEffect(() => { scrollRef.current?.scrollTo(0, 0); }, [step, guidedStage]);
  const acceptAction = <button type="button" disabled={busy} onClick={() => { void submitEvent("ACCEPT").then((ok) => { if (ok) { setStep("ACCEPTED"); setNotice("Chamado aceito. Inicie o deslocamento quando sair para o atendimento."); } }); }} className="field-primary-action w-full rounded-xl bg-[#092f40] px-4 py-3 text-sm font-semibold text-white disabled:opacity-60">{busy ? "Registrando aceite…" : "Aceitar chamado"}</button>;
  const travelAction = <button type="button" disabled={busy} onClick={() => move("TRAVEL_STARTED", "TRAVELING", "Deslocamento registrado. Faça o check-in ao chegar ao local.")} className="field-primary-action w-full rounded-xl bg-[#092f40] px-4 py-3 text-sm font-semibold text-white disabled:opacity-60">{busy ? "Registrando deslocamento…" : "Iniciar deslocamento"}</button>;
  const arrivalAction = <button type="button" disabled={busy} onClick={() => move("CHECK_IN", "CHECKED_IN", "Chegada registrada e atendimento iniciado. Preencha a execução do serviço.")} className="field-primary-action w-full rounded-xl bg-[#092f40] px-4 py-3 text-sm font-semibold text-white disabled:opacity-60">{busy ? "Registrando check-in…" : "Confirmar chegada"}</button>;
  const checkoutAction = <button type="button" disabled={busy} onClick={() => move("CHECK_OUT", "DONE", "Checkout realizado. A OS foi enviada para validação do gestor.")} className="field-primary-action w-full rounded-xl bg-[#092f40] px-4 py-3 text-sm font-semibold text-white disabled:opacity-60">{busy ? "Enviando para validação…" : "Finalizar atendimento"}</button>;
  const executionActions = <>
        {nextStage ? <>
          <button type="button" disabled={busy || !stageComplete} onClick={() => setGuidedStage(nextStage[0])} className="field-primary-action rounded-lg bg-[#092f40] px-4 py-3 text-sm font-semibold text-white disabled:opacity-60">{({ details: "Ver detalhes", report: "Registrar execução", evidence: "Anexar evidências", signature: "Confirmar com cliente", materials: "Revisar materiais" })[nextStage[0]]}</button>
        </> : <button type="button" disabled={busy || pendingItems.length > 0} onClick={() => { void save(); }} className="field-primary-action rounded-lg bg-[#092f40] px-4 py-3 text-sm font-semibold text-white disabled:opacity-60">{busy ? "Salvando execução…" : "Salvar execução"}</button>}
        {previousStage && <button type="button" disabled={busy} onClick={() => setGuidedStage(previousStage[0])} className="min-h-11 rounded-lg border border-slate-300 px-4 text-sm font-semibold text-slate-700">Voltar</button>}
  </>;
  const shell = (content: ReactNode, action?: ReactNode) => <main ref={viewportRef} className="field-mobile-viewport"><section className="field-mobile-shell"><header className="bg-[#092f40] field-mobile-header text-white"><div className="flex items-center justify-between gap-4"><Image src="/oneit-logo-field.png" alt="OneIT" width={132} height={40} className="h-7 w-auto object-contain" priority /><Image src="/servicia-logo-field-white.png" alt="Servicia Facilities Services" width={1582} height={376} className="h-7 w-auto max-w-[52%] object-contain object-right" priority /></div><h1 className="mt-1 text-lg font-semibold">{access.ticket}</h1><p className="mt-1 text-sm text-cyan-100">{stage}</p><p className={`mt-2 text-xs ${online ? "text-emerald-200" : "text-amber-200"}`} role="status">{online ? "Conectado" : "Sem conexão"}</p></header><div ref={scrollRef} className="field-mobile-content space-y-3">{notice ? <p role="status" className="rounded-md bg-slate-100 p-3 text-sm text-slate-800">{notice}</p> : null}{locationStatus !== "idle" && <p role="status" className={`rounded-lg p-3 text-sm ${locationStatus === "persisted" ? "bg-emerald-50 text-emerald-900" : locationStatus === "captured" ? "bg-cyan-50 text-cyan-900" : locationStatus === "acquiring" ? "bg-cyan-50 text-cyan-900" : "bg-amber-50 text-amber-900"}`}>{locationStatus === "persisted" ? `Localização persistida${location ? ` · precisão aproximada de ${Math.round(location.accuracy)} m` : ""}.` : locationStatus === "captured" ? "Localização capturada no dispositivo; registrando o evento…" : locationStatus === "acquiring" ? "Obtendo localização atual do dispositivo…" : "Não foi possível obter o GPS. Tente novamente; se persistir, o evento poderá seguir para revisão administrativa."}</p>}{content}{step !== "DONE" && <details className="border-t border-slate-200 pt-3"><summary className="cursor-pointer py-2 text-sm font-semibold text-slate-700">Histórico da visita</summary>{timeline}</details>}</div>{action && !signatureOpen && <footer className="field-mobile-actions">{action}</footer>}</section></main>;
  const isAssigned = () => step === "ASSIGNED";
  const isAccepted = () => step === "ACCEPTED";
  if (isAssigned()) return shell(<section className="field-step-panel"><p className="field-eyebrow">Chamado recebido</p><h2 className="mt-1 text-xl font-semibold text-slate-950">Aceitar chamado</h2><p className="mt-2 text-sm text-slate-600">Confira o local e o horário. Depois de aceitar, registre a saída quando estiver a caminho.</p><p className="mt-3 font-semibold">{access.title ?? "Visita técnica"}</p><p className="text-sm text-slate-700">{access.address ?? "Endereço não informado"}</p><p className="text-sm text-slate-700">{access.scheduledAt ? new Date(access.scheduledAt).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo" }) : "Horário a combinar"}</p><details className="mt-2"><summary className="cursor-pointer py-2 text-sm font-semibold text-cyan-800">Ver detalhes do chamado</summary>{visitSummary}</details></section>, acceptAction);
  if (isAccepted()) return shell(<section className="field-step-panel"><p className="field-eyebrow">Saída para a visita</p><h2 className="mt-1 text-xl font-semibold text-slate-950">Iniciar deslocamento</h2><p className="mt-2 text-sm text-slate-600">Inicie somente quando estiver saindo em direção ao local do atendimento.</p><p className="mt-3 text-sm">{access.address ?? "Endereço não informado. Consulte o gestor."}</p>{access.address && <a className="inline-flex min-h-11 items-center text-sm font-semibold text-cyan-800 underline" href={`https://waze.com/ul?q=${encodeURIComponent(access.address)}`} target="_blank" rel="noreferrer">Abrir rota no Waze</a>}</section>, travelAction);

  return shell(<>
    {step === "ASSIGNED" && <button type="button" disabled={busy} onClick={() => move("TRAVEL_STARTED", "TRAVELING", "Deslocamento registrado. Faça o check-in ao chegar ao local.")} className="w-full rounded-xl bg-[#092f40] px-4 py-3 text-sm font-semibold text-white disabled:opacity-60">{busy ? "Registrando…" : "Iniciar deslocamento"}</button>}
    {step === "TRAVELING" && <section className="field-step-panel"><p className="field-eyebrow">Chegada</p><h2 className="mt-1 text-xl font-semibold text-slate-950">Chegou ao local do atendimento?</h2><p className="mt-2 text-sm text-slate-600">Confirme ao chegar. Isso registra o início do atendimento.</p></section>}
    {step === "CHECKED_IN" && <>
      <p className="text-sm font-semibold text-slate-700" aria-live="polite">Execução · {stageIndex + 1} de {guidedStages.length} · {guidedStages[stageIndex][1]}</p>
      {guidedStage === "details" && visitSummary}
      {guidedStage === "evidence" && <div><fieldset className="rounded-xl border border-slate-200 p-3"><legend className="px-1 text-sm font-semibold">Fotos da execução</legend><div className="grid grid-cols-2 gap-2"><label className="cursor-pointer rounded-lg border border-dashed border-slate-300 p-3 text-center text-sm font-semibold text-slate-700">Adicionar da galeria<input type="file" accept="image/jpeg,image/png,image/webp" multiple className="sr-only" onChange={(input) => { void addPhotos(input.target.files); input.target.value = ""; }} /></label><label className="cursor-pointer rounded-lg bg-[#092f40] p-3 text-center text-sm font-semibold text-white">Abrir câmera<input type="file" accept="image/jpeg,image/png,image/webp" capture="environment" className="sr-only" onChange={(input) => { void addPhotos(input.target.files); input.target.value = ""; }} /></label></div><p className="mt-2 text-xs text-slate-500">Obrigatório: 3 fotos · até 8 imagens JPG, PNG ou WebP de 12 MB antes da compressão.</p>{evidence.length > 0 && <p className="text-xs text-emerald-700">{evidence.length} foto(s) anexada(s).</p>}</fieldset>{evidenceGallery}</div>}
      {guidedStage === "report" && <div><p className="mb-2 text-sm text-slate-600">Conte o que encontrou e o que fez. Escreva pelo menos 10 caracteres.</p><label className="block text-sm font-semibold">Relatório do atendimento<textarea value={report} onChange={(input) => setReport(input.target.value)} className="mt-2 min-h-32 w-full rounded-xl border p-3 font-normal" placeholder="Diagnóstico, atividades e resultado..." /></label></div>}
      {guidedStage === "materials" && <section aria-labelledby="used-materials-title" className="rounded-xl border border-slate-200 p-4">
        <h2 id="used-materials-title" className="text-sm font-semibold text-slate-950">Materiais utilizados</h2>
        <p className="mt-1 text-xs text-slate-600">Informe as quantidades realmente usadas. O gestor fará a conferência e a precificação pela LPU.</p>
        {!apiAccess ? <p className="mt-3 text-xs text-slate-600">O lançamento de materiais está disponível no atendimento seguro da OS.</p> : materialsReady ? <>
          <div className="mt-3 grid gap-2 sm:grid-cols-[minmax(0,1fr)_96px]">
            <label className="text-sm font-semibold text-slate-800">Material utilizado <span className="font-normal text-slate-500">(opcional)</span>
              <select required value={selectedMaterialId} onChange={(input) => setSelectedMaterialId(input.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm">
                <option value="" disabled>Selecione um material</option>
                {technicianCatalog.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
              </select>
            </label>
            <label className="text-sm font-semibold text-slate-800">Quantidade usada <span className="font-normal text-slate-500">(opcional)</span>
              <div className="mt-1 flex items-center gap-2"><input aria-label="Quantidade usada" value={materialQuantity} onChange={(input) => setMaterialQuantity(input.target.value)} type="number" min="0.001" max="100000" step="0.001" inputMode="decimal" className="w-full rounded-lg border border-slate-300 px-3 py-2.5 text-base" /><span className="min-w-20 rounded-md bg-slate-100 px-2 py-2 text-center text-sm font-bold text-slate-800">{technicianCatalog.find((item) => item.id === selectedMaterialId)?.unit ?? "unidade"}</span></div>
            </label>
          </div>
          <button type="button" onClick={addUsedMaterial} disabled={!selectedMaterialId || usedMaterials.length >= 30} className="mt-2 rounded-lg border border-cyan-800 px-3 py-2 text-sm font-semibold text-cyan-900 disabled:opacity-50">Adicionar material</button>
          {usedMaterials.length ? <ul className="mt-3 divide-y divide-slate-100 rounded-lg border border-slate-200">
            {usedMaterials.map((item) => <li key={item.lpuItemId} className="flex items-center justify-between gap-2 px-3 py-2 text-sm">
              <span>{item.name} · <strong>{item.quantity} {item.unit}</strong></span>
              <button type="button" onClick={() => setUsedMaterials((current) => current.filter((material) => material.lpuItemId !== item.lpuItemId))} aria-label={`Remover ${item.name}`} className="text-xs font-semibold text-red-700">Remover</button>
            </li>)}
          </ul> : <p className="mt-3 rounded-lg bg-slate-50 p-3 text-xs text-slate-600">Nenhum material utilizado. Caso não tenha utilizado materiais neste atendimento, prossiga normalmente.</p>}
          {!technicianCatalog.length && <p className="mt-2 text-xs text-amber-800">Não há materiais de campo vigentes na LPU desta organização. Solicite o cadastro ao gestor.</p>}
        </> : materialsError ? <div className="mt-3 rounded-lg border border-amber-200 bg-amber-50 p-3">
          <p className="text-xs text-amber-900">Não foi possível carregar os materiais. O lançamento é opcional; você pode salvar o atendimento sem materiais e o gestor poderá complementar depois.</p>
          {materialsErrorCode ? <p className="mt-1 text-[11px] font-mono text-amber-800">Código: {materialsErrorCode}</p> : null}
          <button type="button" onClick={() => { setMaterialsReady(false); setMaterialsError(false); setMaterialsErrorCode(null); setMaterialReload((value) => value + 1); }} className="mt-2 text-xs font-semibold text-cyan-900 underline">Tentar novamente</button>
        </div> : <p className="mt-3 text-xs text-slate-500">Carregando materiais cadastrados…</p>}
      </section>}
      {guidedStage === "signature" && <div className="rounded-xl border border-cyan-200 bg-cyan-50 p-4"><p className="text-sm font-semibold text-cyan-950">Nome e assinatura são obrigatórios</p><input value={name} onChange={(input) => { setName(input.target.value); setSignature(""); }} className="mt-3 w-full rounded-lg border bg-white px-3 py-2 text-sm" placeholder="Nome do responsável" /><button type="button" onClick={() => setSignatureOpen(true)} className="mt-2 min-h-11 w-full rounded-lg bg-cyan-700 px-3 py-2 text-sm font-semibold text-white">{signature ? "Assinatura coletada" : "Coletar assinatura"}</button></div>}
      {guidedStage === "materials" && (pendingItems.length ? <section aria-label="Pendências para salvar" className="rounded-xl border border-amber-200 bg-amber-50 p-4"><p className="text-sm font-semibold text-amber-950">Antes de enviar, falta:</p><ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-amber-900">{pendingItems.map((item) => <li key={item}>{item}</li>)}</ul></section> : <p role="status" className="rounded-lg bg-emerald-50 p-3 text-sm text-emerald-900">Tudo preenchido. Salve para revisar e enviar na próxima etapa.</p>)}
    </>}
    {step === "SUBMITTED" && <section className="field-checkout-panel" aria-labelledby="checkout-ready-title"><p className="field-eyebrow">Última etapa</p><h2 id="checkout-ready-title" className="mt-1 text-xl font-semibold text-slate-950">Atendimento pronto para finalização</h2><p className="mt-2 text-sm text-slate-600">Confira o resumo antes de enviar para validação do gestor.</p><dl className="mt-4 grid gap-2 text-sm"><div className="flex items-center justify-between gap-3 border-b border-slate-100 py-2"><dt className="text-slate-600">Relato técnico</dt><dd className="font-semibold text-emerald-700">Registrado</dd></div><div className="flex items-center justify-between gap-3 border-b border-slate-100 py-2"><dt className="text-slate-600">Fotografias</dt><dd className="font-semibold text-slate-900">{evidence.length}</dd></div><div className="flex items-center justify-between gap-3 border-b border-slate-100 py-2"><dt className="text-slate-600">Assinatura</dt><dd className="font-semibold text-emerald-700">Coletada</dd></div><div className="flex items-center justify-between gap-3 py-2"><dt className="text-slate-600">Materiais</dt><dd className="font-semibold text-slate-900">{usedMaterials.length ? `${usedMaterials.length} item(ns)` : "Nenhum"}</dd></div></dl></section>}
    {signatureOpen && <div className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-slate-950/60 p-4"><div role="dialog" aria-modal="true" aria-labelledby="signature-title" className="max-h-full w-full max-w-md overflow-y-auto rounded-xl bg-white p-5 shadow-2xl"><h2 id="signature-title" className="text-lg font-semibold">Assinatura do responsável</h2><p className="mt-1 text-sm text-slate-600">Use o dedo no quadro abaixo.</p><canvas aria-label="Área para desenhar a assinatura" ref={canvas} width={720} height={320} onPointerDown={drawStart} onPointerMove={draw} onPointerUp={() => { drawing.current = false; }} onPointerCancel={() => { drawing.current = false; }} className="mt-3 h-[clamp(96px,28dvh,192px)] w-full touch-none rounded-xl border-2 border-dashed border-slate-300 bg-white" /><div className="mt-4 flex flex-wrap justify-end gap-2"><button type="button" onClick={() => { setSignatureOpen(false); setSignatureReady(false); setSignature(""); }} className="min-h-11 rounded-lg border px-4 py-2 text-sm font-semibold">Cancelar</button><button type="button" onClick={clear} className="min-h-11 rounded-lg border px-4 py-2 text-sm font-semibold">Limpar</button><button type="button" onClick={confirmSignature} className="min-h-11 rounded-lg bg-cyan-700 px-4 py-2 text-sm font-semibold text-white">Confirmar assinatura</button></div></div></div>}
  </>, step === "TRAVELING" ? arrivalAction : step === "SUBMITTED" ? checkoutAction : step === "CHECKED_IN" ? executionActions : undefined);
}
