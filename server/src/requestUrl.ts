const FUNCTION_PATHS = new Set(["/api", "/api/", "/api/index", "/api/index/"]);

/**
 * Path Express should route.
 *
 * A request that already starts with `/api/` (tests, `node`, and a Vercel
 * rewrite that keeps the visitor URL) is returned unchanged. When the
 * rewrite invokes this function at `/api` or `/api/index` and appends the
 * captured `:path*` segment as a `path` query parameter, rebuild `/api/...`
 * so the existing routers still match.
 */
export function urlForExpress(rawUrl: string | undefined): string {
  const raw = rawUrl && rawUrl.length > 0 ? rawUrl : "/";
  const queryIndex = raw.indexOf("?");
  const pathname = queryIndex === -1 ? raw : raw.slice(0, queryIndex);
  const search = queryIndex === -1 ? "" : raw.slice(queryIndex + 1);

  if ((pathname === "/api" || pathname.startsWith("/api/")) && !FUNCTION_PATHS.has(pathname)) {
    return raw;
  }

  const params = new URLSearchParams(search);
  const captured = params.getAll("path").filter((part) => part.length > 0);
  if (captured.length > 0) {
    params.delete("path");
    const rest = params.toString();
    const path = `/api/${captured.join("/")}`;
    return rest ? `${path}?${rest}` : path;
  }

  return raw;
}
