import Link from "next/link";
import { notFound } from "next/navigation";
import { requireUser } from "@/lib/auth/current-user";
import { ManualCompletionForm } from "./completion-form";

export default async function ManualCompletionPage({ params }: { params: Promise<{ id: string }> }) {
  const [{ id }, { supabase, user }] = await Promise.all([params, requireUser()]);
  const { data: ticket } = await supabase.from("tickets").select("id,organization_id,version,servicenow_number,ticket_number,administrative_status,operational_status").eq("id", id).maybeSingle();
  if (!ticket) notFound();
  const [{ data: allowed }, { data: author }, { data: order }] = await Promise.all([
    supabase.rpc("has_ticket_management_role", { target_organization_id: ticket.organization_id }),
    supabase.from("user_profiles").select("full_name,active").eq("id", user.id).maybeSingle(),
    supabase.from("service_orders").select("id,order_number,status,technician_id").eq("ticket_id", id).eq("organization_id", ticket.organization_id)
      .order("created_at", { ascending: false }).limit(1).maybeSingle(),
  ]);
  if (!allowed || !author?.active) notFound();
  const available = order && ["DISPATCHED", "TRAVELING", "CHECKED_IN", "IN_SERVICE"].includes(order.status)
    && ticket.administrative_status !== "CLOSED" && !["CANCELLED", "TECHNICALLY_COMPLETED"].includes(ticket.operational_status);
  const today = new Intl.DateTimeFormat("sv-SE",{timeZone:"America/Sao_Paulo"}).format(new Date());
  const {data: technician} = order?.technician_id ? await supabase.from("technicians").select("full_name").eq("organization_id",ticket.organization_id).eq("id",order.technician_id).maybeSingle() : {data:null};
  const [{ data: catalog, error }, { data: existingMaterials, error: materialError }] = available ? await Promise.all([
    supabase.from("field_service_lpu_items").select("id,description,unit").eq("organization_id", ticket.organization_id)
      .eq("kind", "material").eq("active", true).lte("valid_from",today).or(`valid_until.is.null,valid_until.gte.${today}`).order("description"),
    supabase.from("service_order_material_usages").select("lpu_item_id,material_name,quantity,unit").eq("service_order_id", order.id),
  ]) : [{ data: [], error: null }, { data: [], error:null }];
  const existing = new Set((existingMaterials ?? []).map((item) => item.lpu_item_id));
  return <section className="mx-auto max-w-3xl space-y-4 p-5 sm:p-8">
    <Link href={`/portal/tickets/${id}`} className="text-sm text-sky-900 underline">Voltar ao chamado</Link>
    <h1 className="text-2xl font-semibold">Registrar conclusão manual</h1>
    <p>{ticket.servicenow_number ? `ServiceNow ${ticket.servicenow_number}` : ticket.ticket_number}{order ? ` · ${order.order_number}` : ""}</p>
    {(existingMaterials ?? []).length ? <section className="border-y border-slate-200 py-3 text-sm">
      <h2 className="font-semibold">Materiais já registrados</h2>
      <ul>{existingMaterials?.map((item) => <li key={item.lpu_item_id}>{item.material_name} · {item.quantity} {item.unit}</li>)}</ul>
    </section> : null}
    {error || materialError ? <p role="alert">Não foi possível consultar o catálogo de materiais.</p> : available
      ? <ManualCompletionForm ticketId={id} version={ticket.version} orderId={order.id}
        catalog={(catalog ?? []).filter((item) => !existing.has(item.id))} technician={technician?.full_name ?? null} author={author.full_name} />
      : <p role="status">A conclusão manual requer uma ordem de serviço ativa e despachada.</p>}
  </section>;
}
