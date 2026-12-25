// Portal home page (/): entry cards for both applications plus a model
// metrics card (R², MAE, training rows). A Server Component — metrics are
// fetched on the server and rendered into the initial HTML, so the browser
// makes no extra request; with no click handlers, no "use client" is needed.
// Data source: the Python backend's /api/model-info, which forwards the
// ml-api model metadata.
import Link from "next/link";
import { PYTHON_API_INTERNAL_URL } from "@/lib/api";
import type { ModelInfo } from "@/lib/types";

// Server Component: model info is fetched on the server for first paint,
// with a graceful fallback if the backends are not up yet.
// Returns null instead of throwing on failure, so the home page still loads
// when the backend is down, just without the metrics card. Response shape:
// ModelInfo in lib/types.ts ({ model_type, features, coefficients, metrics,
// training_rows, notes }).
async function loadModelInfo(): Promise<ModelInfo | null> {
  try {
    const response = await fetch(`${PYTHON_API_INTERNAL_URL}/api/model-info`, {
      cache: "no-store",
    });
    if (!response.ok) return null;
    return (await response.json()) as ModelInfo;
  } catch {
    return null;
  }
}

export default async function HomePage() {
  // ModelInfo | null from loadModelInfo() above; checked before rendering.
  const model = await loadModelInfo();
  return (
    <div className="space-y-8">
      <section>
        <h1 className="text-3xl font-bold text-ink">Housing price portal</h1>
        <p className="mt-2 max-w-3xl text-slate-600">
          Two applications, one shared ML model. The estimator is backed by a
          Python (FastAPI) service; market analysis by a Java (Spring Boot)
          service. Both call the same containerised regression model from Task 1.
        </p>
      </section>

      <section className="grid gap-6 md:grid-cols-2">
        <Link href="/estimator"
          className="rounded-xl bg-white p-6 shadow-sm ring-1 ring-slate-200 transition hover:ring-accent">
          <h2 className="text-xl font-semibold text-ink">Property Value Estimator</h2>
          <p className="mt-2 text-sm text-slate-600">
            Enter a property, get a predicted price with a feature-by-feature
            breakdown, keep a history, and compare properties side by side.
          </p>
          <p className="mt-4 text-sm font-semibold text-accent">Open estimator →</p>
        </Link>
        <Link href="/market"
          className="rounded-xl bg-white p-6 shadow-sm ring-1 ring-slate-200 transition hover:ring-accent">
          <h2 className="text-xl font-semibold text-ink">Property Market Analysis</h2>
          <p className="mt-2 text-sm text-slate-600">
            Dashboard over the 50-property dataset: segment filters, aggregate
            statistics, what-if analysis, sortable table, CSV/PDF export.
          </p>
          <p className="mt-4 text-sm font-semibold text-accent">Open market analysis →</p>
        </Link>
      </section>

      <section className="rounded-xl bg-white p-6 shadow-sm ring-1 ring-slate-200">
        <h2 className="text-lg font-semibold text-ink">The model</h2>
        {/* Conditional rendering: metrics when available, guidance otherwise. */}
        {model ? (
          <>
            <dl className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <div>
                <dt className="text-sm text-slate-500">Model</dt>
                <dd className="font-semibold text-ink">{model.model_type}</dd>
              </div>
              <div>
                <dt className="text-sm text-slate-500">Training rows</dt>
                <dd className="font-semibold text-ink">{model.training_rows}</dd>
              </div>
              <div>
                <dt className="text-sm text-slate-500">Held-out R²</dt>
                {/* metrics is Record<string, number>; test_r2/test_mae are held-out metrics. */}
                <dd className="font-semibold text-ink">{model.metrics.test_r2}</dd>
              </div>
              <div>
                <dt className="text-sm text-slate-500">Held-out MAE</dt>
                <dd className="font-semibold text-ink">
                  ${Math.round(model.metrics.test_mae).toLocaleString()}
                </dd>
              </div>
            </dl>
            <p className="mt-4 text-sm text-slate-500">{model.notes}</p>
          </>
        ) : (
          <p className="mt-2 text-sm text-slate-500">
            Model service is not reachable yet. Start the stack with{" "}
            <code className="rounded bg-slate-100 px-1.5 py-0.5">docker compose up --build</code>{" "}
            and refresh — the applications below will still explain what to check.
          </p>
        )}
      </section>
    </div>
  );
}
