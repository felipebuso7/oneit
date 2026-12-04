import Link from "next/link";
import DashboardPage from "./dashboard/page";

export default async function PortalHomePage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  return <><DashboardPage searchParams={searchParams} /><div className="mx-auto max-w-7xl px-5 pb-8 sm:px-8"><Link className="text-sm font-semibold text-[#0b4b78] underline-offset-4 hover:underline" href="/portal/field-service">Abrir Agendamento de OS</Link></div></>;
}
