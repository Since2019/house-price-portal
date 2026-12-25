"use client";
// Global error boundary: Next.js renders this automatically when a page
// throws during rendering. It must be a Client Component because the retry
// button binds an onClick handler, which Server Components cannot do.
// It fetches nothing itself; `error` and `reset` are props injected by Next.js.

// `error` is the caught error; `reset` re-renders the failed segment.
export default function ErrorPage({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <div role="alert" className="rounded-xl bg-white p-10 text-center shadow-sm ring-1 ring-slate-200">
      <h1 className="text-xl font-bold text-ink">Something went wrong</h1>
      <p className="mt-2 text-sm text-slate-500">{error.message}</p>
      {/* Binding the framework-provided `reset` to onClick is why this is a Client Component. */}
      <button
        onClick={reset}
        className="mt-5 rounded-lg bg-accent px-5 py-2.5 font-semibold text-white hover:bg-accentDark"
      >
        Try again
      </button>
    </div>
  );
}
