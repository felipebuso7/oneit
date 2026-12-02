export function hasSameOrigin(request: Request) {
  try {
    const internal = new URL(request.url);
    if (!['http:', 'https:'].includes(internal.protocol)) return false;
    // Next may normalize the internal hostname to localhost. Use the incoming
    // Host authority; never trust client-supplied forwarded-host as an allowlist.
    const host = request.headers.get('host') ?? internal.host;
    const target = new URL(`${internal.protocol}//${host}`);
    if (target.username || target.password || target.pathname !== '/' || target.search || target.hash) return false;
    const origin = request.headers.get('origin');
    if (origin === target.origin) return true;
    // The production apex redirects to the canonical www host. A cached tab
    // can retain the apex origin while its POST follows that redirect. Accept
    // only this exact HTTPS alias pair; never trust forwarded-host or arbitrary
    // subdomains as an origin allowlist.
    if (target.protocol === 'https:' && origin) {
      const originUrl = new URL(origin);
      const productionHosts = new Set(['oneit.tec.br', 'www.oneit.tec.br']);
      return productionHosts.has(originUrl.hostname.toLowerCase())
        && productionHosts.has(target.hostname.toLowerCase())
        && originUrl.protocol === 'https:'
        && originUrl.port === target.port;
    }
    return false;
  } catch { return false; }
}
