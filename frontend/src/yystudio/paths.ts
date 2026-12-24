/**
 * Base-URL-aware path helpers for the standalone YYStudio Velxio Fork.
 *
 * Ensures every static asset (`/playground-runtime/...`, `/yystudio/firmware/...`)
 * and local dev/Pages API endpoint (`api/ai/...`, `api/bridge/...`) resolves
 * identically whether the app runs standalone at `/` (`VITE_BASE_URL=/`) or
 * mounted inside `yystudio-docs` at `/playground/` (`VITE_BASE_URL=/playground/`).
 */

export function getYYBaseUrl(): string {
  const raw =
    typeof import.meta !== 'undefined' && import.meta.env?.BASE_URL
      ? String(import.meta.env.BASE_URL)
      : '/';
  const withLeading = raw.startsWith('/') ? raw : `/${raw}`;
  return withLeading.endsWith('/') ? withLeading : `${withLeading}/`;
}

export function yyAssetUrl(relativePath: string): string {
  const clean = relativePath.replace(/^\/+/, '');
  return `${getYYBaseUrl()}${clean}`;
}

export function yyApiUrl(relativePath: string): string {
  const clean = relativePath.replace(/^\/+/, '');
  return `${getYYBaseUrl()}api/${clean}`;
}

export function yyDocsUrl(): string {
  const configured =
    typeof import.meta !== 'undefined' && import.meta.env?.VITE_YY_DOCS_URL
      ? String(import.meta.env.VITE_YY_DOCS_URL).trim()
      : '';
  if (configured) return configured;
  return getYYBaseUrl() === '/' ? 'https://docs.yystudio.cc/' : '/';
}
