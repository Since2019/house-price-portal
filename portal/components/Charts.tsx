"use client";
// Two hand-rolled charts: BarChart (horizontal bars) and ScatterChart (SVG scatter plot); no charting library.
// Client Components: callers EstimatorApp/MarketApp are client components,
// so anything they import joins the client boundary; the charts themselves are stateless and render purely from props.
// All data arrives via props from the parent; this file does no fetching and holds no state.

/** Small dependency-free charts (accessible: every chart has a text table
 *  or aria-label alongside it in the pages that use them). */

// Props from the parent: title; items, the data rows [{label, value}]; and
// format, a formatter passed as a prop (e.g. formatPrice) that turns numbers into "$250,880".
export function BarChart({
  title,
  items,
  format,
}: {
  title: string;
  items: { label: string; value: number }[];
  format: (v: number) => string;
}) {
  // max: largest absolute value across bars, used for width percentages; floored at 1 to avoid dividing by zero.
  // Math.abs because contributions can be negative (red bars); length compares magnitude only.
  const max = Math.max(...items.map((i) => Math.abs(i.value)), 1);
  return (
    <figure aria-label={title} className="w-full">
      <figcaption className="mb-2 text-sm font-semibold text-ink">{title}</figcaption>
      <div className="space-y-2">
        {/* One row per item: label left, bar in the middle (width = |value|/max), value right. label is the unique key. */}
        {items.map((item) => (
          <div key={item.label} className="grid grid-cols-[9rem_1fr_7rem] items-center gap-2 text-sm">
            <span className="truncate text-slate-600">{item.label}</span>
            <span className="h-5 rounded bg-slate-100" role="img"
              aria-label={`${item.label}: ${format(item.value)}`}>
              <span
                className={`block h-5 rounded ${item.value < 0 ? "bg-rose-400" : "bg-accent"}`}
                style={{ width: `${Math.max(2, (Math.abs(item.value) / max) * 100)}%` }}
              />
            </span>
            <span className="text-right font-medium text-ink">{format(item.value)}</span>
          </div>
        ))}
      </div>
    </figure>
  );
}

// Props: points [{x, y}] (parent maps property rows to area -> x, price -> y); xLabel/yLabel are axis names.
export function ScatterChart({
  title,
  points,
  xLabel,
  yLabel,
}: {
  title: string;
  points: { x: number; y: number }[];
  xLabel: string;
  yLabel: string;
}) {
  const width = 640;
  const height = 320;
  const pad = 48;
  const xs = points.map((p) => p.x);
  const ys = points.map((p) => p.y);
  const minX = Math.min(...xs);
  const maxX = Math.max(...xs);
  const minY = Math.min(...ys);
  const maxY = Math.max(...ys);
  // sx/sy: linear scales converting data coordinates to SVG pixel coordinates.
  // (maxX - minX || 1) guards a zero denominator when all x values match. sy is flipped: screen y grows downward, data y upward.
  const sx = (x: number) => pad + ((x - minX) / (maxX - minX || 1)) * (width - pad * 2);
  const sy = (y: number) => height - pad - ((y - minY) / (maxY - minY || 1)) * (height - pad * 2);
  return (
    <figure aria-label={title} className="w-full">
      <figcaption className="mb-2 text-sm font-semibold text-ink">{title}</figcaption>
      <svg viewBox={`0 0 ${width} ${height}`} className="w-full rounded border border-slate-200 bg-white"
        role="img" aria-label={`${title}. ${points.length} properties plotted.`}>
        <line x1={pad} y1={height - pad} x2={width - pad} y2={height - pad} stroke="#cbd5e1" />
        <line x1={pad} y1={pad} x2={pad} y2={height - pad} stroke="#cbd5e1" />
        {/* One <circle> per point; cx/cy are scaled pixel coordinates; <title> is the browser's hover tooltip. */}
        {points.map((p, i) => (
          <circle key={i} cx={sx(p.x)} cy={sy(p.y)} r={5} fill="#0e7c86" opacity={0.75}>
            <title>{`${xLabel}: ${p.x}, ${yLabel}: ${p.y.toLocaleString()}`}</title>
          </circle>
        ))}
        <text x={width / 2} y={height - 8} textAnchor="middle" fontSize="13" fill="#475569">{xLabel}</text>
        <text x={14} y={height / 2} textAnchor="middle" fontSize="13" fill="#475569"
          transform={`rotate(-90 14 ${height / 2})`}>{yLabel}</text>
        <text x={pad} y={height - pad + 18} fontSize="11" fill="#64748b">{minX}</text>
        <text x={width - pad} y={height - pad + 18} fontSize="11" fill="#64748b" textAnchor="end">{maxX}</text>
        <text x={pad - 6} y={sy(maxY) + 4} fontSize="11" fill="#64748b" textAnchor="end">
          {Math.round(maxY / 1000)}k
        </text>
        <text x={pad - 6} y={sy(minY) + 4} fontSize="11" fill="#64748b" textAnchor="end">
          {Math.round(minY / 1000)}k
        </text>
      </svg>
    </figure>
  );
}
