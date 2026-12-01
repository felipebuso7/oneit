/** Keep portal navigation links internal and resilient to duplicated absolute URLs. */
export function normalizeNavigationHref(value: string): string {
  const href = value.trim();
  if (!href) return "/portal";

  // A malformed configuration can concatenate an absolute URL to an internal
  // path (for example `/portal/field-servicehttps://oneit.tec.br/...`).
  // Keep the intended internal route instead of sending the browser to a 404.
  const duplicateProtocol = href.indexOf("https://", 1);
  if (duplicateProtocol > 0) return href.slice(0, duplicateProtocol);

  if (href.startsWith("https://") || href.startsWith("http://")) {
    try {
      const parsed = new URL(href);
      return `${parsed.pathname}${parsed.search}${parsed.hash}`;
    } catch {
      return "/portal";
    }
  }

  return href.startsWith("/") ? href : `/${href}`;
}
