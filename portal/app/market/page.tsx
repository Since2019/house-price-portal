// Route page for /market (App 2, market analysis): loads the initial data
// on the server, then hands off to the client component for interaction.
// As a Server Component it can async/await fetch directly; this code runs
// only in the Next.js server (the portal container under Docker), never in
// the browser. Data comes from two Java backend endpoints:
// /api/market/stats (aggregates) and /api/market/properties (50 rows).
import MarketApp from "@/components/MarketApp";
import { JAVA_API_INTERNAL_URL } from "@/lib/api";
import type { MarketStats, PropertyRow } from "@/lib/types";

// Server Component: initial dashboard data is loaded on the server
// (React Server Components), then the client component takes over for
// filtering, sorting and what-if interactions.
// Loads the initial data. Always returns the same { stats, properties,
// error } shape on success or failure, so the page needs no null branches.
async function loadInitial() {
  try {
    // Promise.all issues both requests in parallel. cache: "no-store"
    // disables Next.js fetch caching so each visit gets fresh data.
    // JAVA_API_INTERNAL_URL is the container-network address, not the
    // browser-facing localhost URL.
    const [statsRes, propsRes] = await Promise.all([
      fetch(`${JAVA_API_INTERNAL_URL}/api/market/stats`, { cache: "no-store" }),
      fetch(`${JAVA_API_INTERNAL_URL}/api/market/properties`, { cache: "no-store" }),
    ]);
    if (!statsRes.ok || !propsRes.ok) throw new Error("Java backend returned an error");
    // The `as` assertions state the expected shapes (defined in lib/types.ts);
    // they are compile-time only and perform no runtime validation.
    // stats: { count, average_price, median_price, ..., by_bedrooms,
    // by_school_band, by_decade }; properties: { properties: PropertyRow[] },
    // each row being the seven features plus id and price.
    const stats = (await statsRes.json()) as MarketStats;
    const data = (await propsRes.json()) as { properties: PropertyRow[] };
    return { stats, properties: data.properties, error: null as string | null };
  } catch {
    return {
      stats: null,
      properties: [] as PropertyRow[],
      error:
        "Market data could not be loaded on the server. Start the stack (docker compose up --build), then use Apply filters — the dashboard will load from the Java backend.",
    };
  }
}

// The page itself is async, as Server Components may be: it awaits the data
// before rendering HTML. stats/properties/error come from loadInitial()
// above, not from props.
export default async function MarketPage() {
  const { stats, properties, error } = await loadInitial();
  return (
    <div className="space-y-6">
      <section>
        <h1 className="text-3xl font-bold text-ink">Property Market Analysis</h1>
        <p className="mt-2 text-slate-600">
          App 2 — Next.js frontend, Java (Spring Boot) backend with cached
          aggregate statistics, ML model container for what-if analysis.
        </p>
      </section>
      {/* Server-loaded data seeds the client component (hence the initial*
          prefix); filtering, sorting and what-if then run in the browser. */}
      <MarketApp initialStats={stats} initialProperties={properties} initialError={error} />
    </div>
  );
}
