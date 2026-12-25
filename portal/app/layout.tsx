// Root layout: the shared frame for every page — header navigation, footer,
// and a slot for the active route. It is a Server Component (no interactive
// state); next/link's <Link> provides client-side navigation and can be used
// from a Server Component, so the layout itself need not become one.
// It fetches nothing; `children` is the page component Next.js injects for
// the current route.
import type { Metadata } from "next";
import Link from "next/link";
import "./globals.css";

// Next.js convention export: the framework reads this to emit <title> and
// <meta description>; nothing in this file calls it directly.
export const metadata: Metadata = {
  title: "Property Portal — Estimator & Market Analysis",
  description:
    "Unified Next.js portal: Property Value Estimator (Python backend) and Property Market Analysis (Java backend), both powered by the housing price ML model.",
};

// Navigation items: `href` is the route, `label` the display text; rendered
// as a row of links via .map below.
const NAV = [
  { href: "/", label: "Overview" },
  { href: "/estimator", label: "Value Estimator" },
  { href: "/market", label: "Market Analysis" },
];

// `children` is typed ReactNode (anything renderable) and comes from the
// framework: at /estimator it is the estimator page. Only the root layout
// may render <html> and <body> — an App Router convention.
export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>
        <header className="bg-ink text-white shadow">
          <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-4 sm:px-6">
            <Link href="/" className="text-lg font-bold tracking-tight">
              Property Portal
            </Link>
            <nav aria-label="Applications" className="flex gap-2">
              {/* Standard list rendering: .map returns JSX per item, keyed by the
                  unique, stable href so React can reconcile efficiently. */}
              {NAV.map((item) => (
                <Link
                  key={item.href}
                  href={item.href}
                  className="rounded-lg px-3 py-2 text-sm font-medium text-slate-200 transition hover:bg-white/10 hover:text-white focus:outline-none focus:ring-2 focus:ring-white/60"
                >
                  {item.label}
                </Link>
              ))}
            </nav>
          </div>
        </header>
        {/* The active page renders here; navigation swaps only `children`. */}
        <main className="mx-auto max-w-6xl px-4 py-8 sm:px-6">{children}</main>
        <footer className="mx-auto max-w-6xl px-4 pb-10 text-sm text-slate-500 sm:px-6">
          One Next.js portal, two backends: Python (FastAPI) for estimates,
          Java (Spring Boot) for market analysis, one shared ML model service.
        </footer>
      </body>
    </html>
  );
}
