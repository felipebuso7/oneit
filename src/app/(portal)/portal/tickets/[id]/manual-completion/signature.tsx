"use client";

import { useRef, useState } from "react";

export function Signature({technician, onChange}: {technician:string|null; onChange:(image:string)=>void}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const drawing = useRef(false);
  const generation = useRef(0);
  const [role,setRole] = useState("CUSTOMER");
  const [error,setError] = useState("");
  const upload = useRef<HTMLInputElement>(null);
  function clear() {
    generation.current++;
    drawing.current=false;
    canvas.current?.getContext("2d")?.clearRect(0,0,700,280);
    if(upload.current) upload.current.value="";
    onChange("");
    setError("");
  }
  function save() {
    drawing.current=false;
    const png = canvas.current?.toDataURL("image/png");
    if (!png || png.length>262144) {
      onChange("");
      setError("A imagem ficou grande. Recorte apenas a assinatura e tente novamente.");
      return;
    }
    setError("");
    onChange(png);
  }
  async function load(file:File) {
    clear();
    const key=generation.current;
    try {
      if(file.size>4194304 || !["image/jpeg","image/png","image/webp"].includes(file.type)) throw new Error();
      const image = await createImageBitmap(file);
      try {
        if(key!==generation.current) return;
        const ctx=canvas.current?.getContext("2d");
        if(!ctx) throw new Error();
        const scale=Math.min(700/image.width,280/image.height);
        const w=image.width*scale,h=image.height*scale;
        ctx.drawImage(image,(700-w)/2,(280-h)/2,w,h);
        save();
      } finally { image.close(); }
    } catch { if(key===generation.current) setError("Use uma assinatura em PNG, JPEG ou WebP de até 4 MB."); }
  }
  function point(e:React.PointerEvent<HTMLCanvasElement>) {
    const rect=e.currentTarget.getBoundingClientRect();
    return [(e.clientX-rect.left)*700/rect.width,(e.clientY-rect.top)*280/rect.height] as const;
  }
  return <fieldset className="space-y-3 border-t pt-4 text-sm">
    <legend className="font-semibold">Assinatura do atendimento</legend>
    <label className="grid gap-1">Quem assina?
      <select className="rounded-lg border p-2" name="signerRole" value={role} onChange={e=>{clear();setRole(e.target.value);}}>
        <option value="CUSTOMER">Solicitante</option>
        {technician && <option value="TECHNICIAN">Técnico responsável · {technician}</option>}
      </select>
    </label>
    {role==="CUSTOMER" ? <label className="grid gap-1">Nome de quem assina
      <input name="signerName" required minLength={2} maxLength={140} className="rounded-lg border p-2"/>
    </label> : <label className="grid gap-1">Por que o solicitante não assinou?
      <textarea name="noCustomerReason" required minLength={5} maxLength={500} className="rounded-lg border p-2"/>
      A assinatura de {technician} registra a execução técnica e não representa aceite do cliente.
    </label>}
    <label className="grid gap-1">Anexar assinatura em PNG, JPEG ou WebP de até 4 MB
      <input ref={upload} type="file" accept="image/png,image/jpeg,image/webp" onChange={e=>{const file=e.target.files?.[0];if(file) void load(file);}}/>
    </label>
    <p>Ou assine no espaço abaixo com o dedo ou o mouse.</p>
    <canvas ref={canvas} width={700} height={280} aria-label="Espaço para assinar" className="block w-full touch-none rounded-lg border border-slate-400 bg-white"
      onPointerDown={e=>{
        if(!e.isPrimary) return;
        const ctx=e.currentTarget.getContext("2d");
        if(!ctx) return;
        generation.current++;
        e.currentTarget.setPointerCapture(e.pointerId);
        drawing.current=true;
        ctx.beginPath(); ctx.lineWidth=3; ctx.lineCap="round"; ctx.moveTo(...point(e));
      }}
      onPointerMove={e=>{
        if(!drawing.current || !e.isPrimary) return;
        const ctx=e.currentTarget.getContext("2d");
        ctx?.lineTo(...point(e));ctx?.stroke();
      }}
      onPointerUp={()=>{if(drawing.current) save();}} onPointerCancel={clear}/>
    <button type="button" onClick={clear} className="oneit-btn oneit-btn--secondary">Limpar assinatura</button>
    {error && <p role="alert">{error}</p>}
  </fieldset>;
}
