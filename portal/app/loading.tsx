// Global loading UI: by Next.js convention, loading.tsx is shown while a
// page's server-side data is still loading (React Suspense underneath).
// A Server Component with no interaction, so no JavaScript is sent for it.
// Static placeholder only — no data source.
export default function Loading() {
  return (
    <div role="status" className="rounded-xl bg-white p-10 text-center shadow-sm ring-1 ring-slate-200">
      <p className="animate-pulse text-slate-500">Loading…</p>
    </div>
  );
}
