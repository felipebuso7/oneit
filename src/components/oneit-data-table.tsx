import type { ReactNode } from "react";

type OneitDataTableProps = { headers: readonly ReactNode[]; children: ReactNode; caption?: string };

export function OneitDataTable({ headers, children, caption }: OneitDataTableProps) {
  return <div className="overflow-x-auto rounded-[var(--oneit-radius-lg)] border border-[var(--oneit-line)] bg-white" data-oneit-data-table>
    <table className="min-w-full border-collapse text-left text-sm">
      {caption && <caption className="sr-only">{caption}</caption>}
      <thead className="bg-[var(--oneit-surface-muted)] text-xs font-semibold text-slate-600"><tr>{headers.map((header, index) => <th key={index} scope="col" className="whitespace-nowrap border-b border-[var(--oneit-line)] px-4 py-3 text-left">{header}</th>)}</tr></thead>
      <tbody className="divide-y divide-slate-100 [&>tr]:transition-colors [&>tr:hover]:bg-slate-50 [&>tr:focus-within]:bg-[var(--oneit-brand-100)]">{children}</tbody>
    </table>
  </div>;
}
