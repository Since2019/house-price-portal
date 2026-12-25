"use client";
// App 1 estimator: seven-feature form -> Python backend estimate -> result table and contribution chart -> history and comparison.
// Client Component: useState for the form, onSubmit/onChange handlers, browser fetch, and
// history in localStorage all require the browser, hence "use client" on the first line.
// Data sources: user input plus the 10 samples in lib/samples.ts; estimates come from POST {PYTHON_API_URL}/api/estimates.
// No props (app/estimator/page.tsx renders <EstimatorApp /> directly); all data comes from local state and fetch.

import { useMemo, useState } from "react";
import { BarChart } from "./Charts";
import { useEstimateHistory } from "@/hooks/useEstimateHistory";
import { PYTHON_API_URL, fetchJson } from "@/lib/api";
import { SAMPLE_PROPERTIES } from "@/lib/samples";
import {
  FEATURE_LABELS,
  formatPrice,
  type Estimate,
  type PropertyFeatures,
} from "@/lib/types";

// FIELDS: the seven field names, taken from the keys of FEATURE_LABELS. The form inputs, validation, and request-body assembly all iterate it,
// keeping field order consistent across all three. The `as` assertion narrows Object.keys' string[] to the field-name union for type checking.
const FIELDS = Object.keys(FEATURE_LABELS) as (keyof PropertyFeatures)[];

// RULES: per-field validation range, input step, and hint text. Mirrors the backend Pydantic ranges (validation on both layers).
const RULES: Record<keyof PropertyFeatures, { min: number; max: number; step: string; hint: string }> = {
  square_footage: { min: 100, max: 20000, step: "10", hint: "100 – 20,000" },
  bedrooms: { min: 0, max: 20, step: "1", hint: "0 – 20, whole number" },
  bathrooms: { min: 0.5, max: 20, step: "0.5", hint: "0.5 – 20, half steps" },
  year_built: { min: 1800, max: 2100, step: "1", hint: "1800 – 2100" },
  lot_size: { min: 100, max: 200000, step: "100", hint: "100 – 200,000" },
  distance_to_city_center: { min: 0, max: 200, step: "0.1", hint: "0 – 200 miles" },
  school_rating: { min: 0, max: 10, step: "0.1", hint: "0 – 10" },
};

// Client-side validation: `values` is the raw form string map {field: "1850"}; returns an error map {field: message}, empty when valid.
// Form values are strings, not numbers, so inputs can be empty or partial (e.g. "7."); converted with Number on submit.
function validate(values: Record<string, string>): Record<string, string> {
  const errors: Record<string, string> = {};
  for (const field of FIELDS) {
    const raw = values[field]?.trim() ?? "";
    const rule = RULES[field];
    if (!raw) {
      errors[field] = `${FEATURE_LABELS[field]} is required.`;
      continue;
    }
    const value = Number(raw);
    if (Number.isNaN(value)) {
      errors[field] = "Enter a number.";
    } else if (value < rule.min || value > rule.max) {
      errors[field] = `Must be between ${rule.min} and ${rule.max}.`;
    } else if ((field === "bedrooms" || field === "year_built") && !Number.isInteger(value)) {
      errors[field] = "Must be a whole number.";
    }
  }
  return errors;
}

// State: useState(initial) returns [value, setter]; updating state re-renders the component.
export default function EstimatorApp() {
  // label: property name input value (local state, initially "My property").
  const [label, setLabel] = useState("My property");
  // values: input strings for the seven fields. Lazy initializer (runs only on first render),
  // seeded from SAMPLE_PROPERTIES[0] (Sample 1) with numbers stringified, so the form is pre-filled on load.
  const [values, setValues] = useState<Record<string, string>>(() =>
    Object.fromEntries(
      FIELDS.map((f) => [f, String(SAMPLE_PROPERTIES[0].property[f])]),
    ),
  );
  // errors: validation error map from validate(), shown per field; empty means no errors.
  // result: latest estimate (Estimate shape, see lib/types.ts); null before the first run, showing placeholder text.
  // busy: request-in-flight flag; disables buttons to prevent duplicate submits and switches the button label.
  // apiError: error message when the backend is unreachable; null when there is none.
  // compareIds: indexes of history entries ticked for comparison (a Set of indexes, since history entries have no unique id).
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [result, setResult] = useState<Estimate | null>(null);
  const [busy, setBusy] = useState(false);
  const [apiError, setApiError] = useState<string | null>(null);
  const [compareIds, setCompareIds] = useState<Set<number>>(new Set());
  // Custom hook: useEstimateHistory (hooks/useEstimateHistory.ts) uses useState + useEffect
  // to persist history in localStorage. Destructured: history, add (one), addMany (batch), clear.
  // This component only calls it; storage details stay inside the hook.
  const { history, add, addMany, clear } = useEstimateHistory();

  // compared: derived from history by picking the entries in compareIds; not stored as separate state.
  // useMemo caches it, recomputing only when [history, compareIds] changes instead of filtering on every render.
  const compared = useMemo(
    () => history.filter((_, i) => compareIds.has(i)),
    [history, compareIds],
  );

  // Runs on form submit ("Estimate value"); `event` is the form event passed by React.
  async function submit(event: React.FormEvent) {
    // Prevent the browser's default submit (full-page reload); the fetch below handles it instead.
    event.preventDefault();
    const fieldErrors = validate(values);
    setErrors(fieldErrors);
    if (Object.keys(fieldErrors).length > 0) return;
    setBusy(true);
    setApiError(null);
    try {
      // Convert each string in `values` to Number to build the backend's property object:
      // { square_footage: 1550, bedrooms: 3, bathrooms: 2, year_built: 1997, lot_size: 6800,
      //   distance_to_city_center: 4.1, school_rating: 7.6 }
      const property = Object.fromEntries(
        FIELDS.map((f) => [f, Number(values[f])]),
      ) as unknown as PropertyFeatures;
      // POST with JSON body { label, property }; fetchJson<Estimate> types the response as Estimate:
      // { label, property, predicted_price, currency, contributions: [{feature, value, coefficient, contribution}...],
      //   intercept, estimated_at }. `estimate` is the parsed response object.
      const estimate = await fetchJson<Estimate>(`${PYTHON_API_URL}/api/estimates`, {
        method: "POST",
        body: JSON.stringify({ label: label || "Property", property }),
      });
      // Store the response: setResult re-renders the result panel (price, contribution table, chart); add prepends it to history.
      setResult(estimate);
      add(estimate);
    } catch (error) {
      setApiError(
        `Could not get an estimate. Is the Python backend running on ${PYTHON_API_URL}? (${(error as Error).message})`,
      );
    } finally {
      setBusy(false);
    }
  }

  // "Predict all 10 samples": sends the whole SAMPLE_PROPERTIES array as `items` to the batch endpoint;
  // response shape { estimates: Estimate[] } (10 entries). addMany prepends them to history,
  // setResult shows the first, and setCompareIds ticks indexes 0-9 so the comparison section shows all 10 side by side.
  async function predictSamples() {
    setBusy(true);
    setApiError(null);
    try {
      const data = await fetchJson<{ estimates: Estimate[] }>(
        `${PYTHON_API_URL}/api/estimates/batch`,
        { method: "POST", body: JSON.stringify({ items: SAMPLE_PROPERTIES }) },
      );
      addMany(data.estimates);
      setResult(data.estimates[0] ?? null);
      setCompareIds(new Set(data.estimates.map((_, i) => i)));
    } catch (error) {
      setApiError(
        `Batch prediction failed. Is the Python backend running on ${PYTHON_API_URL}? (${(error as Error).message})`,
      );
    } finally {
      setBusy(false);
    }
  }

  // Load a sample from the dropdown into the form: setLabel/setValues replace state wholesale (immutable update;
  // the old object is never mutated), so React sees a new reference and re-renders.
  function loadSample(index: number) {
    const sample = SAMPLE_PROPERTIES[index];
    setLabel(sample.label);
    setValues(Object.fromEntries(FIELDS.map((f) => [f, String(sample.property[f])])));
    setErrors({});
  }

  // Toggle a comparison checkbox. Functional update setCompareIds(prev => ...): prev is the previous Set;
  // copy it, add/remove, and return the copy -- mutating and re-setting the same Set would look unchanged to React.
  function toggleCompare(index: number) {
    setCompareIds((prev) => {
      const next = new Set(prev);
      if (next.has(index)) next.delete(index);
      else next.add(index);
      return next;
    });
  }

  return (
    <div className="space-y-8">
      <section className="grid gap-6 lg:grid-cols-2">
        {/* Form. noValidate disables native browser validation; validate() above reports errors instead. */}
        <form onSubmit={submit} noValidate className="rounded-xl bg-white p-6 shadow-sm ring-1 ring-slate-200">
          <h2 className="text-lg font-semibold text-ink">Property details</h2>
          <p className="mt-1 text-sm text-slate-500">
            Scored by the Python backend, which calls the ML model container.
          </p>

          <label className="mt-4 block text-sm font-medium text-ink" htmlFor="label">
            Label
          </label>
          {/* Controlled component: value is bound to state and onChange writes input back to state,
              so state always decides what is displayed. e.target.value is the input's current text. */}
          <input id="label" value={label} onChange={(e) => setLabel(e.target.value)}
            className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/30" />

          <label className="mt-4 block text-sm font-medium text-ink" htmlFor="sample">
            Or load one of the 10 sample properties from the dataset
          </label>
          <select id="sample" defaultValue="" onChange={(e) => e.target.value && loadSample(Number(e.target.value))}
            className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 focus:border-accent focus:outline-none">
            <option value="">Choose a sample…</option>
            {/* Sample dropdown options: s is the sample, i its index, passed to loadSample on selection. */}
            {SAMPLE_PROPERTIES.map((s, i) => (
              <option key={s.label} value={i}>{s.label}</option>
            ))}
          </select>

          <div className="mt-4 grid gap-4 sm:grid-cols-2">
            {/* Seven fields render seven inputs: label from FEATURE_LABELS, range/step from RULES,
                value bound to values[field]; typing spreads {...values, [field]: newValue} to update only that field. */}
            {FIELDS.map((field) => (
              <div key={field}>
                <label className="block text-sm font-medium text-ink" htmlFor={field}>
                  {FEATURE_LABELS[field]}
                </label>
                <input
                  id={field}
                  type="number"
                  inputMode="decimal"
                  step={RULES[field].step}
                  value={values[field]}
                  aria-invalid={Boolean(errors[field])}
                  aria-describedby={errors[field] ? `${field}-error` : `${field}-hint`}
                  onChange={(e) => setValues({ ...values, [field]: e.target.value })}
                  className={`mt-1 w-full rounded-lg border px-3 py-2 focus:outline-none focus:ring-2 ${
                    errors[field]
                      ? "border-rose-500 focus:ring-rose-200"
                      : "border-slate-300 focus:border-accent focus:ring-accent/30"
                  }`}
                />
                {/* Error in red for this field, otherwise the grey range hint. */}
                {errors[field] ? (
                  <p id={`${field}-error`} role="alert" className="mt-1 text-sm text-rose-600">{errors[field]}</p>
                ) : (
                  <p id={`${field}-hint`} className="mt-1 text-xs text-slate-400">{RULES[field].hint}</p>
                )}
              </div>
            ))}
          </div>

          {/* Short-circuit render: the error banner appears only when apiError is set. */}
          {apiError && (
            <p role="alert" className="mt-4 rounded-lg bg-rose-50 px-4 py-3 text-sm text-rose-700">{apiError}</p>
          )}

          <div className="mt-6 flex flex-wrap gap-3">
            <button type="submit" disabled={busy}
              className="rounded-lg bg-accent px-5 py-2.5 font-semibold text-white transition hover:bg-accentDark disabled:opacity-50">
              {busy ? "Estimating…" : "Estimate value"}
            </button>
            <button type="button" onClick={predictSamples} disabled={busy}
              className="rounded-lg bg-white px-5 py-2.5 font-semibold text-accent ring-1 ring-accent transition hover:bg-accent/5 disabled:opacity-50">
              Predict all 10 samples
            </button>
          </div>
        </form>

        {/* Result panel: placeholder while result is null; otherwise price, contribution table, and bar chart. */}
        <section aria-live="polite" className="rounded-xl bg-white p-6 shadow-sm ring-1 ring-slate-200">
          <h2 className="text-lg font-semibold text-ink">Estimate</h2>
          {result ? (
            <>
              <p className="mt-3 text-sm text-slate-500">{result.label}</p>
              <p className="text-4xl font-bold text-ink">{formatPrice(result.predicted_price)}</p>
              <div className="mt-5 overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead>
                    <tr className="border-b border-slate-200 text-slate-500">
                      <th className="py-2 pr-3 font-medium">Feature</th>
                      <th className="py-2 pr-3 font-medium">Value</th>
                      <th className="py-2 font-medium">Contribution</th>
                    </tr>
                  </thead>
                  <tbody>
                    {/* One table row per contribution: c.feature, c.value (input), c.contribution (amount). */}
                    {result.contributions.map((c) => (
                      <tr key={c.feature} className="border-b border-slate-100">
                        <td className="py-2 pr-3">{FEATURE_LABELS[c.feature as keyof PropertyFeatures] ?? c.feature}</td>
                        <td className="py-2 pr-3">{c.value.toLocaleString()}</td>
                        <td className="py-2">{formatPrice(c.contribution)}</td>
                      </tr>
                    ))}
                    <tr>
                      <td className="py-2 pr-3 text-slate-500">Intercept</td>
                      <td className="py-2 pr-3" />
                      <td className="py-2">{formatPrice(result.intercept)}</td>
                    </tr>
                  </tbody>
                </table>
              </div>
              <div className="mt-6">
                {/* Map contributions to the chart's {label, value} shape for BarChart; format is the price formatter. */}
                <BarChart
                  title="How each feature moves the estimate (coefficient × value)"
                  items={result.contributions.map((c) => ({
                    label: FEATURE_LABELS[c.feature as keyof PropertyFeatures] ?? c.feature,
                    value: c.contribution,
                  }))}
                  format={formatPrice}
                />
              </div>
            </>
          ) : (
            <p className="mt-3 text-sm text-slate-500">
              Fill in the form and choose “Estimate value”, or predict all 10
              sample properties at once. Results appear here as a table and a chart.
            </p>
          )}
        </section>
      </section>

      <section className="rounded-xl bg-white p-6 shadow-sm ring-1 ring-slate-200">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-lg font-semibold text-ink">History</h2>
          {history.length > 0 && (
            <button onClick={clear} className="text-sm font-medium text-rose-600 hover:underline">
              Clear history
            </button>
          )}
        </div>
        {history.length === 0 ? (
          <p className="mt-2 text-sm text-slate-500">No estimates yet. Your previous estimates will be kept here (in this browser).</p>
        ) : (
          <>
            <p className="mt-2 text-sm text-slate-500">Tick two or more to compare them side by side below.</p>
            <div className="mt-3 overflow-x-auto">
              <table className="w-full min-w-[640px] text-left text-sm">
                <thead>
                  <tr className="border-b border-slate-200 text-slate-500">
                    <th className="py-2 pr-3 font-medium">Compare</th>
                    <th className="py-2 pr-3 font-medium">Label</th>
                    <th className="py-2 pr-3 font-medium">Sq ft</th>
                    <th className="py-2 pr-3 font-medium">Beds</th>
                    <th className="py-2 pr-3 font-medium">Baths</th>
                    <th className="py-2 pr-3 font-medium">Built</th>
                    <th className="py-2 font-medium">Estimated price</th>
                  </tr>
                </thead>
                <tbody>
                  {/* History table: one row per entry; i is the index (checkbox state from compareIds.has(i)). */}
                  {history.map((estimate, i) => (
                    <tr key={`${estimate.estimated_at}-${i}`} className="border-b border-slate-100">
                      <td className="py-2 pr-3">
                        <input type="checkbox" checked={compareIds.has(i)}
                          onChange={() => toggleCompare(i)}
                          aria-label={`Compare ${estimate.label}`} className="h-4 w-4 accent-teal-700" />
                      </td>
                      <td className="py-2 pr-3 font-medium">{estimate.label}</td>
                      <td className="py-2 pr-3">{estimate.property.square_footage.toLocaleString()}</td>
                      <td className="py-2 pr-3">{estimate.property.bedrooms}</td>
                      <td className="py-2 pr-3">{estimate.property.bathrooms}</td>
                      <td className="py-2 pr-3">{estimate.property.year_built}</td>
                      <td className="py-2 font-semibold text-ink">{formatPrice(estimate.predicted_price)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </section>

      {/* Comparison: shown once at least two entries are ticked. The table is transposed -- rows are fields, columns are properties --
          so the outer loop is FIELDS (rows) and the inner loop is compared (columns); e.property[field] reads each value. */}
      {compared.length >= 2 && (
        <section className="rounded-xl bg-white p-6 shadow-sm ring-1 ring-slate-200">
          <h2 className="text-lg font-semibold text-ink">Comparison</h2>
          <div className="mt-4 overflow-x-auto">
            <table className="w-full min-w-[560px] text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200">
                  <th className="py-2 pr-3 font-medium text-slate-500">Feature</th>
                  {compared.map((e, i) => (
                    <th key={i} className="py-2 pr-3 font-semibold text-ink">{e.label}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {FIELDS.map((field) => (
                  <tr key={field} className="border-b border-slate-100">
                    <td className="py-2 pr-3 text-slate-500">{FEATURE_LABELS[field]}</td>
                    {compared.map((e, i) => (
                      <td key={i} className="py-2 pr-3">{e.property[field].toLocaleString()}</td>
                    ))}
                  </tr>
                ))}
                <tr>
                  <td className="py-2 pr-3 font-medium text-slate-500">Estimated price</td>
                  {compared.map((e, i) => (
                    <td key={i} className="py-2 pr-3 font-bold text-ink">{formatPrice(e.predicted_price)}</td>
                  ))}
                </tr>
              </tbody>
            </table>
          </div>
          <div className="mt-6">
            <BarChart
              title="Estimated prices compared"
              items={compared.map((e) => ({ label: e.label, value: e.predicted_price }))}
              format={formatPrice}
            />
          </div>
        </section>
      )}
    </div>
  );
}
