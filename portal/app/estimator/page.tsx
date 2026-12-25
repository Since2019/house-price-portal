// Route shell for /estimator (App 1, the value estimator): heading plus the
// interactive component. This is a Server Component — no state or event
// handlers here, so no "use client"; the form lives in EstimatorApp, which
// declares "use client" itself. This file fetches nothing; EstimatorApp
// calls the Python backend from the browser on submit.
// "@/..." is a path alias for the portal/ root, avoiding relative "../../".
import EstimatorApp from "@/components/EstimatorApp";

export default function EstimatorPage() {
  return (
    <div className="space-y-6">
      <section>
        <h1 className="text-3xl font-bold text-ink">Property Value Estimator</h1>
        <p className="mt-2 text-slate-600">
          App 1 — Next.js frontend, Python (FastAPI) backend, ML model container.
        </p>
      </section>
      {/* Server/client boundary: below this point form state lives in the browser. */}
      <EstimatorApp />
    </div>
  );
}
