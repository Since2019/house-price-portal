// API base-URL configuration and a shared fetch wrapper. A plain module,
// importable from both server and client code. The same code runs in two
// places — the browser, which needs localhost ports, and the server inside
// Docker, which needs internal service names — hence the public/internal
// URL pairs below.
/**
 * API base URLs.
 *
 * Browser code runs on the user's machine, so it uses the host-published
 * ports (localhost:8001 / localhost:8080). Server Components run inside
 * the portal container under docker compose, so they use the internal
 * service names via *_INTERNAL_URL env vars, falling back to the public
 * URLs for local `npm run dev`.
 */
// NEXT_PUBLIC_ variables are inlined into the browser bundle by Next.js;
// these are the public URLs for browser-side fetches. ?? falls back to the
// default localhost address when the variable is unset.
export const PYTHON_API_URL =
  process.env.NEXT_PUBLIC_PYTHON_API_URL ?? "http://localhost:8001";
export const JAVA_API_URL =
  process.env.NEXT_PUBLIC_JAVA_API_URL ?? "http://localhost:8080";

// Internal URLs (no NEXT_PUBLIC_ prefix, server-only): under docker compose
// these point at service names such as http://python-backend:8001; unset
// under local `npm run dev`, they fall back to the public URLs.
export const PYTHON_API_INTERNAL_URL =
  process.env.PYTHON_API_INTERNAL_URL ?? PYTHON_API_URL;
export const JAVA_API_INTERNAL_URL =
  process.env.JAVA_API_INTERNAL_URL ?? JAVA_API_URL;

// Shared request helper. The generic <T> lets callers declare the expected
// response shape (e.g. fetchJson<Estimate>(...)) for typed results; it is a
// compile-time contract only, with no runtime validation of the payload.
// `init` carries the caller's fetch options (method, body, ...); it is
// spread here and given a JSON Content-Type header.
export async function fetchJson<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, {
    ...init,
    headers: { "Content-Type": "application/json", ...(init?.headers ?? {}) },
  });
  // Non-2xx responses throw, preferring detail/message from the JSON body
  // (FastAPI errors use { detail: ... }) and falling back to the status
  // line. Callers catch the Error and surface it in the UI.
  if (!response.ok) {
    let detail = `${response.status} ${response.statusText}`;
    try {
      const body = await response.json();
      detail = body.detail ?? body.message ?? JSON.stringify(body);
    } catch {
      /* keep status text */
    }
    throw new Error(detail);
  }
  return response.json() as Promise<T>;
}
