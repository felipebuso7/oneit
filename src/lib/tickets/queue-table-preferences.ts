export const ticketQueueColumns = ["status", "fsm", "servicenow", "requester", "location", "service", "technician", "schedule"] as const;

export type TicketQueueColumn = (typeof ticketQueueColumns)[number];

export type TicketQueuePreferences = {
  order: TicketQueueColumn[];
  widths: Record<TicketQueueColumn, number>;
};

const inMemorySnapshots = new Map<string, string>();

export function getTicketQueuePreferencesSnapshot(storageKey: string): string | null {
  const memorySnapshot = inMemorySnapshots.get(storageKey);
  if (memorySnapshot !== undefined) return memorySnapshot;
  try {
    return window.localStorage.getItem(storageKey);
  } catch {
    return null;
  }
}

export function subscribeToTicketQueuePreferences(storageKey: string, onChange: () => void) {
  if (typeof window === "undefined") return () => undefined;
  const eventName = `oneit:ticket-queue-preferences:${storageKey}`;
  const onStorage = (event: StorageEvent) => {
    if (event.key !== storageKey) return;
    if (event.newValue === null) inMemorySnapshots.delete(storageKey);
    else inMemorySnapshots.set(storageKey, event.newValue);
    onChange();
  };
  window.addEventListener("storage", onStorage);
  window.addEventListener(eventName, onChange);
  return () => {
    window.removeEventListener("storage", onStorage);
    window.removeEventListener(eventName, onChange);
  };
}

export function writeTicketQueuePreferencesSnapshot(storageKey: string, value: TicketQueuePreferences) {
  const serialized = JSON.stringify(value);
  inMemorySnapshots.set(storageKey, serialized);
  try {
    window.localStorage.setItem(storageKey, serialized);
    window.dispatchEvent(new Event(`oneit:ticket-queue-preferences:${storageKey}`));
    return true;
  } catch {
    window.dispatchEvent(new Event(`oneit:ticket-queue-preferences:${storageKey}`));
    return false;
  }
}

export const ticketQueueColumnConfig: Record<TicketQueueColumn, { label: string; defaultWidth: number; minWidth: number; maxWidth: number }> = {
  status: { label: "Situação", defaultWidth: 118, minWidth: 108, maxWidth: 220 },
  fsm: { label: "Chamado FSM", defaultWidth: 110, minWidth: 100, maxWidth: 200 },
  servicenow: { label: "ServiceNow", defaultWidth: 108, minWidth: 100, maxWidth: 210 },
  requester: { label: "Solicitante", defaultWidth: 134, minWidth: 120, maxWidth: 320 },
  location: { label: "Polo", defaultWidth: 122, minWidth: 110, maxWidth: 270 },
  service: { label: "Serviço", defaultWidth: 130, minWidth: 118, maxWidth: 330 },
  technician: { label: "Técnico", defaultWidth: 100, minWidth: 92, maxWidth: 210 },
  schedule: { label: "Agendamento", defaultWidth: 125, minWidth: 118, maxWidth: 240 },
};

export const defaultTicketQueuePreferences: TicketQueuePreferences = {
  order: [...ticketQueueColumns],
  widths: Object.fromEntries(ticketQueueColumns.map((column) => [column, ticketQueueColumnConfig[column].defaultWidth])) as Record<TicketQueueColumn, number>,
};

export function parseTicketQueuePreferences(raw: string | null): TicketQueuePreferences {
  if (!raw) return cloneDefaults();
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object") return cloneDefaults();
    const value = parsed as { order?: unknown; widths?: unknown };
    const candidateOrder = Array.isArray(value.order) ? value.order.filter(isTicketQueueColumn) : [];
    const order = [...new Set(candidateOrder)];
    for (const column of ticketQueueColumns) if (!order.includes(column)) order.push(column);

    const candidateWidths = value.widths && typeof value.widths === "object" ? value.widths as Record<string, unknown> : {};
    const widths = { ...defaultTicketQueuePreferences.widths };
    for (const column of ticketQueueColumns) {
      const width = candidateWidths[column];
      if (typeof width === "number" && Number.isFinite(width)) {
        widths[column] = clampTicketQueueColumnWidth(column, width);
      }
    }
    return { order, widths };
  } catch {
    return cloneDefaults();
  }
}

export function clampTicketQueueColumnWidth(column: TicketQueueColumn, width: number) {
  const { minWidth, maxWidth } = ticketQueueColumnConfig[column];
  return Math.round(Math.min(maxWidth, Math.max(minWidth, width)));
}

export function reorderTicketQueueColumns(order: TicketQueueColumn[], source: TicketQueueColumn, target: TicketQueueColumn): TicketQueueColumn[] {
  if (source === target || !order.includes(source) || !order.includes(target)) return [...order];
  const next = order.filter((column) => column !== source);
  next.splice(next.indexOf(target), 0, source);
  return next;
}

function isTicketQueueColumn(value: unknown): value is TicketQueueColumn {
  return typeof value === "string" && (ticketQueueColumns as readonly string[]).includes(value);
}

function cloneDefaults(): TicketQueuePreferences {
  return { order: [...defaultTicketQueuePreferences.order], widths: { ...defaultTicketQueuePreferences.widths } };
}
