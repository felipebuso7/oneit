/** Formata a competência persistida sem depender do parser de datas do navegador. */
export function formatMeasurementCompetence(value: string | null | undefined, locale = "pt-BR"): string {
  if (!value) return "—";
  const match = /^([0-9]{4})-([0-9]{2})(?:-[0-9]{2})?$/.exec(value.trim());
  if (!match) return value;
  const month = Number(match[2]);
  if (month < 1 || month > 12) return value;
  return new Intl.DateTimeFormat(locale, { month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(Date.UTC(Number(match[1]), month - 1, 1)));
}
