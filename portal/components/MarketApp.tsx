"use client";
// App 2 market analysis — all interactive behavior: filters, KPI cards, grouped bar charts, scatter plot, what-if comparison, and the sortable, exportable property table.
// Client Component: filtering, sorting, and what-if need state and click handlers, so this runs in the browser.
// Data arrives in two stages: the parent (app/market/page.tsx) fetches the initial data server-side and passes it in as props (initial*),
// and each subsequent Apply filters / Run what-if fetches the Java backend (JAVA_API_URL) directly from the browser.

import { useMemo, useState } from "react";
import { BarChart, ScatterChart } from "./Charts";
import { JAVA_API_URL, fetchJson } from "@/lib/api";
import {
  FEATURE_LABELS,
  formatPrice,
  type MarketStats,
  type PropertyFeatures,
  type PropertyRow,
} from "@/lib/types";

// Filters: the filter shape. All five fields are strings — as in the valuation form, an input may be empty mid-edit; values are handled when the query string is built.
// EMPTY_FILTERS is the all-empty initial filter state, also used by the Reset button.
interface Filters {
  minBedrooms: string;
  maxPrice: string;
  minSchoolRating: string;
  maxDistance: string;
  minYearBuilt: string;
}

const EMPTY_FILTERS: Filters = {
  minBedrooms: "",
  maxPrice: "",
  minSchoolRating: "",
  maxDistance: "",
  minYearBuilt: "",
};

// Builds the URL query string from the filters, e.g. "minBedrooms=3&maxPrice=300000". Empty fields are omitted (not sent = not filtered on).
// URLSearchParams is the browser's built-in query-string helper and handles encoding.
function filterQuery(filters: Filters): string {
  const params = new URLSearchParams();
  Object.entries(filters).forEach(([key, value]) => {
    if (value.trim()) params.set(key, value.trim());
  });
  return params.toString();
}

// Default base property for the what-if comparison; the initial scenario builds on it with more floor area, an extra half-bathroom, and a higher school rating.
const BASE_PROPERTY: PropertyFeatures = {
  square_footage: 1700,
  bedrooms: 3,
  bathrooms: 2,
  year_built: 2000,
  lot_size: 7200,
  distance_to_city_center: 4.5,
  school_rating: 7.8,
};

// Props come from the parent's server-side fetch in app/market/page.tsx: initialStats (statistics object),
// initialProperties (property rows), and initialError (message if that fetch failed). They seed the state below directly.
export default function MarketApp({
  initialStats,
  initialProperties,
  initialError,
}: {
  initialStats: MarketStats | null;
  initialProperties: PropertyRow[];
  initialError: string | null;
}) {
  // ----- State -----
  // stats: aggregate statistics (MarketStats), seeded from initialStats and replaced by each filter response.
  // properties: property rows for the current filters, seeded from initialProperties; read by both the scatter plot and the table.
  // filters: string values of the five filter inputs. sortBy/direction: table sort field and order (client-side only, no request).
  // busy/error: in-flight flag and error message; error is seeded from the initialError prop.
  const [stats, setStats] = useState<MarketStats | null>(initialStats);
  const [properties, setProperties] = useState<PropertyRow[]>(initialProperties);
  const [filters, setFilters] = useState<Filters>(EMPTY_FILTERS);
  const [sortBy, setSortBy] = useState<keyof PropertyRow>("price");
  const [direction, setDirection] = useState<"asc" | "desc">("asc");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(initialError);

  // base/scenario: the seven features of the two what-if properties (numeric, bound directly to number inputs).
  // whatIf: the what-if response { base_price, scenario_price, delta, delta_percent }; null until first run.
  const [base, setBase] = useState<PropertyFeatures>(BASE_PROPERTY);
  const [scenario, setScenario] = useState<PropertyFeatures>({
    ...BASE_PROPERTY,
    square_footage: 2100,
    bathrooms: 2.5,
    school_rating: 8.8,
  });
  const [whatIf, setWhatIf] = useState<{
    base_price: number;
    scenario_price: number;
    delta: number;
    delta_percent: number;
  } | null>(null);
  const [whatIfError, setWhatIfError] = useState<string | null>(null);

  // sorted is derived: a copy of properties ordered by sortBy/direction. Copy first ([...properties]) because
  // sort() mutates in place and must not disturb state. useMemo re-sorts only when the data or sort settings change.
  const sorted = useMemo(() => {
    const rows = [...properties];
    rows.sort((a, b) => {
      const diff = Number(a[sortBy]) - Number(b[sortBy]);
      return direction === "asc" ? diff : -diff;
    });
    return rows;
  }, [properties, sortBy, direction]);

  // Apply filters: build the query string and call both endpoints in parallel (Promise.all).
  // Response shapes: stats is a MarketStats object; the properties endpoint returns { properties: PropertyRow[] }.
  // setStats/setProperties push the new data into state, re-rendering the KPIs, charts, and table.
  // Takes `next` instead of reading filters state: Reset passes EMPTY_FILTERS before that state update has landed.
  async function applyFilters(next: Filters) {
    setBusy(true);
    setError(null);
    try {
      const query = filterQuery(next);
      const [newStats, data] = await Promise.all([
        fetchJson<MarketStats>(`${JAVA_API_URL}/api/market/stats?${query}`),
        fetchJson<{ properties: PropertyRow[] }>(
          `${JAVA_API_URL}/api/market/properties?${query}`,
        ),
      ]);
      setStats(newStats);
      setProperties(data.properties);
    } catch (e) {
      setError(
        `Could not load market data. Is the Java backend running on ${JAVA_API_URL}? (${(e as Error).message})`,
      );
    } finally {
      setBusy(false);
    }
  }

  // Run what-if: POST { base, scenario } to the Java backend, which calls ml-api to price both properties and
  // returns { base_price, scenario_price, delta, delta_percent }, stored in whatIf state for the three cards below.
  // fetchJson<typeof whatIf> reuses the whatIf state type as the generic instead of restating the shape.
  async function runWhatIf() {
    setWhatIfError(null);
    try {
      const result = await fetchJson<typeof whatIf>(`${JAVA_API_URL}/api/market/what-if`, {
        method: "POST",
        body: JSON.stringify({ base, scenario }),
      });
      setWhatIf(result);
    } catch (e) {
      setWhatIfError(`What-if failed (${(e as Error).message}). Check the Java and ML services.`);
    }
  }

  // Header click: clicking the current sort column flips the direction; a new column sorts ascending. State only — sorted recomputes.
  function toggleSort(field: keyof PropertyRow) {
    if (sortBy === field) {
      setDirection(direction === "asc" ? "desc" : "asc");
    } else {
      setSortBy(field);
      setDirection("asc");
    }
  }

  // kpis is derived: five figures picked from stats as [{label, value}], mapped to five KPI cards below.
  // Empty when stats is null (no data). Computed on each render rather than stored — derivable values don't belong in state.
  const kpis = stats
    ? [
        { label: "Properties", value: String(stats.count) },
        { label: "Average price", value: formatPrice(stats.average_price) },
        { label: "Median price", value: formatPrice(stats.median_price) },
        { label: "Avg $ / sq ft", value: formatPrice(stats.average_price_per_sqft) },
        { label: "Price range", value: `${formatPrice(stats.min_price)} – ${formatPrice(stats.max_price)}` },
      ]
    : [];

  // Column definitions: field is the data key, label the header text. Headers render by mapping over this; a click passes field to toggleSort.
  const columns: { field: keyof PropertyRow; label: string }[] = [
    { field: "id", label: "ID" },
    { field: "square_footage", label: "Sq ft" },
    { field: "bedrooms", label: "Beds" },
    { field: "bathrooms", label: "Baths" },
    { field: "year_built", label: "Built" },
    { field: "lot_size", label: "Lot" },
    { field: "distance_to_city_center", label: "Distance" },
    { field: "school_rating", label: "School" },
    { field: "price", label: "Price" },
  ];

  return (
    <div className="space-y-8">
      {/* Filter panel. print:hidden hides it in print/PDF export, leaving only the data sections. */}
      <section className="rounded-xl bg-white p-6 shadow-sm ring-1 ring-slate-200 print:hidden">
        <h2 className="text-lg font-semibold text-ink">Filter the market segment</h2>
        <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
          {(
            [
              ["minBedrooms", "Min bedrooms", "e.g. 3"],
              ["maxPrice", "Max price ($)", "e.g. 300000"],
              ["minSchoolRating", "Min school rating", "e.g. 8"],
              ["maxDistance", "Max distance (miles)", "e.g. 5"],
              ["minYearBuilt", "Built from year", "e.g. 2000"],
            ] as [keyof Filters, string, string][]
          // The five filter inputs render from this config array of [field, label, placeholder] tuples.
          // Each input is controlled by filters[field]; typing replaces one key via { ...filters, [field]: value }.
          // Note: inside a JS expression, only // comments are valid here, not JSX {/* */}.
          ).map(([field, label, placeholder]) => (
            <div key={field}>
              <label className="block text-sm font-medium text-ink" htmlFor={field}>{label}</label>
              <input id={field} type="number" inputMode="decimal" placeholder={placeholder}
                value={filters[field]}
                onChange={(e) => setFilters({ ...filters, [field]: e.target.value })}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/30" />
            </div>
          ))}
        </div>
        <div className="mt-5 flex flex-wrap gap-3">
          <button onClick={() => applyFilters(filters)} disabled={busy}
            className="rounded-lg bg-accent px-5 py-2.5 font-semibold text-white transition hover:bg-accentDark disabled:opacity-50">
            {busy ? "Loading…" : "Apply filters"}
          </button>
          <button onClick={() => { setFilters(EMPTY_FILTERS); applyFilters(EMPTY_FILTERS); }} disabled={busy}
            className="rounded-lg bg-white px-5 py-2.5 font-semibold text-accent ring-1 ring-accent transition hover:bg-accent/5 disabled:opacity-50">
            Reset
          </button>
          {/* CSV export is a plain link to the Java download endpoint (not a fetch), carrying the current filters in the query string. */}
          <a href={`${JAVA_API_URL}/api/market/export.csv?${filterQuery(filters)}`}
            className="rounded-lg bg-white px-5 py-2.5 font-semibold text-ink ring-1 ring-slate-300 transition hover:bg-slate-50">
            Export CSV
          </a>
          <button onClick={() => window.print()}
            className="rounded-lg bg-white px-5 py-2.5 font-semibold text-ink ring-1 ring-slate-300 transition hover:bg-slate-50">
            Export PDF (print)
          </button>
        </div>
        {error && (
          <p role="alert" className="mt-4 rounded-lg bg-rose-50 px-4 py-3 text-sm text-rose-700">{error}</p>
        )}
      </section>

      {/* KPI cards and the four charts render only when stats is present; when null, the error banner above explains why. */}
      {stats && (
        <>
          <section aria-label="Key figures" className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
            {/* One card per kpis entry: kpi.label as the caption, kpi.value as the headline figure. */}
            {kpis.map((kpi) => (
              <div key={kpi.label} className="rounded-xl bg-white p-5 shadow-sm ring-1 ring-slate-200">
                <p className="text-sm text-slate-500">{kpi.label}</p>
                <p className="mt-1 text-xl font-bold text-ink">{kpi.value}</p>
              </div>
            ))}
          </section>

          <section className="grid gap-6 lg:grid-cols-2">
            <div className="rounded-xl bg-white p-6 shadow-sm ring-1 ring-slate-200">
              {/* The three grouped bar charts follow the same pattern: each stats grouping (by_bedrooms, etc.) maps to {label, value} for BarChart,
                  with labels like "3 bed (15)" carrying the group count and value as the group average price. The scatter plot maps properties to {x: square footage, y: price}. */}
              <BarChart title="Average price by bedrooms"
                items={stats.by_bedrooms.map((g) => ({ label: `${g.bedrooms} bed (${g.count})`, value: g.average_price }))}
                format={formatPrice} />
            </div>
            <div className="rounded-xl bg-white p-6 shadow-sm ring-1 ring-slate-200">
              <BarChart title="Average price by school rating band"
                items={stats.by_school_band.map((g) => ({ label: `${g.band} (${g.count})`, value: g.average_price }))}
                format={formatPrice} />
            </div>
            <div className="rounded-xl bg-white p-6 shadow-sm ring-1 ring-slate-200">
              <BarChart title="Average price by decade built"
                items={stats.by_decade.map((g) => ({ label: `${g.decade} (${g.count})`, value: g.average_price }))}
                format={formatPrice} />
            </div>
            <div className="rounded-xl bg-white p-6 shadow-sm ring-1 ring-slate-200">
              <ScatterChart title="Price vs square footage"
                points={properties.map((p) => ({ x: p.square_footage, y: p.price }))}
                xLabel="Square footage" yLabel="Price ($)" />
            </div>
          </section>
        </>
      )}

      <section className="rounded-xl bg-white p-6 shadow-sm ring-1 ring-slate-200 print:hidden">
        <h2 className="text-lg font-semibold text-ink">What-if analysis</h2>
        <p className="mt-1 text-sm text-slate-500">
          Change the scenario on the right; the Java backend scores both
          properties with the ML model and reports the difference.
        </p>
        <div className="mt-5 grid gap-6 lg:grid-cols-2">
          {(
            [
              ["Base property", base, setBase],
              ["Scenario", scenario, setScenario],
            ] as [string, PropertyFeatures, (p: PropertyFeatures) => void][]
          // Both what-if input groups share this rendering code: each config entry is [title, current value object, its setter],
          // and the inner loop walks the seven fields. Any edit replaces the object via { ...value, [field]: Number(input) }.
          ).map(([title, value, setValue]) => (
            <fieldset key={title} className="rounded-lg ring-1 ring-slate-200 p-4">
              <legend className="px-2 text-sm font-semibold text-ink">{title}</legend>
              <div className="grid gap-3 sm:grid-cols-2">
                {(Object.keys(FEATURE_LABELS) as (keyof PropertyFeatures)[]).map((field) => (
                  <div key={field}>
                    <label className="block text-sm text-slate-600" htmlFor={`${title}-${field}`}>
                      {FEATURE_LABELS[field]}
                    </label>
                    <input id={`${title}-${field}`} type="number" step="any" value={value[field]}
                      onChange={(e) => setValue({ ...value, [field]: Number(e.target.value) })}
                      className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/30" />
                  </div>
                ))}
              </div>
            </fieldset>
          ))}
        </div>
        <button onClick={runWhatIf}
          className="mt-5 rounded-lg bg-accent px-5 py-2.5 font-semibold text-white transition hover:bg-accentDark">
          Run what-if
        </button>
        {whatIfError && (
          <p role="alert" className="mt-4 rounded-lg bg-rose-50 px-4 py-3 text-sm text-rose-700">{whatIfError}</p>
        )}
        {/* The three result cards appear once whatIf has a result: base price, scenario price, and the difference (green when delta >= 0, red otherwise). */}
        {whatIf && (
          <div aria-live="polite" className="mt-5 grid gap-4 sm:grid-cols-3">
            <div className="rounded-lg bg-sand p-4">
              <p className="text-sm text-slate-500">Base estimate</p>
              <p className="text-2xl font-bold text-ink">{formatPrice(whatIf.base_price)}</p>
            </div>
            <div className="rounded-lg bg-sand p-4">
              <p className="text-sm text-slate-500">Scenario estimate</p>
              <p className="text-2xl font-bold text-ink">{formatPrice(whatIf.scenario_price)}</p>
            </div>
            <div className="rounded-lg bg-sand p-4">
              <p className="text-sm text-slate-500">Difference</p>
              <p className={`text-2xl font-bold ${whatIf.delta >= 0 ? "text-emerald-700" : "text-rose-600"}`}>
                {whatIf.delta >= 0 ? "+" : ""}{formatPrice(whatIf.delta)} ({whatIf.delta_percent}%)
              </p>
            </div>
          </div>
        )}
      </section>

      <section className="rounded-xl bg-white p-6 shadow-sm ring-1 ring-slate-200">
        <h2 className="text-lg font-semibold text-ink">
          Properties ({sorted.length}) — click a column to sort
        </h2>
        <div className="mt-4 overflow-x-auto">
          <table className="w-full min-w-[760px] text-left text-sm">
            <thead>
              <tr className="border-b border-slate-200 text-slate-500">
                {/* Headers map over columns, one button per column; the active sort column shows a ↑/↓ arrow. */}
                {columns.map((col) => (
                  <th key={col.field} className="py-2 pr-3 font-medium">
                    <button onClick={() => toggleSort(col.field)}
                      aria-label={`Sort by ${col.label}`}
                      className="font-medium hover:text-ink">
                      {col.label}
                      {sortBy === col.field ? (direction === "asc" ? " ↑" : " ↓") : ""}
                    </button>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {/* Table body: one <tr> per row in sorted; p is a single property row, keyed by p.id (its unique id). */}
              {sorted.map((p) => (
                <tr key={p.id} className="border-b border-slate-100 hover:bg-sand/60">
                  <td className="py-2 pr-3">{p.id}</td>
                  <td className="py-2 pr-3">{p.square_footage.toLocaleString()}</td>
                  <td className="py-2 pr-3">{p.bedrooms}</td>
                  <td className="py-2 pr-3">{p.bathrooms}</td>
                  <td className="py-2 pr-3">{p.year_built}</td>
                  <td className="py-2 pr-3">{p.lot_size.toLocaleString()}</td>
                  <td className="py-2 pr-3">{p.distance_to_city_center}</td>
                  <td className="py-2 pr-3">{p.school_rating}</td>
                  <td className="py-2 font-semibold text-ink">{formatPrice(p.price)}</td>
                </tr>
              ))}
              {sorted.length === 0 && (
                <tr><td colSpan={columns.length} className="py-6 text-center text-slate-500">
                  No properties match these filters.
                </td></tr>
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
