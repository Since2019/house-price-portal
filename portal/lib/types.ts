// Shared frontend type definitions plus two small helpers (field labels and
// price formatting). Interfaces exist only at compile time; they describe
// the backend JSON so editors can complete field names and catch typos.
// Field names deliberately keep the backend's snake_case (e.g.
// square_footage), so responses are used as-is with no renaming. Importable
// from server and client alike; `import type` emits no runtime code.

// The seven features of one property, shared by estimate requests, what-if
// analysis and the sample data.
export interface PropertyFeatures {
  square_footage: number;
  bedrooms: number;
  bathrooms: number;
  year_built: number;
  lot_size: number;
  distance_to_city_center: number;
  school_rating: number;
}

// One feature's contribution to the predicted price:
// contribution = coefficient × value, computed by the backend and rendered
// here as a table and bar chart. The seven contributions plus the intercept
// sum to predicted_price.
export interface Contribution {
  feature: string;
  value: number;
  coefficient: number;
  contribution: number;
}

// Response shape of POST /api/estimates: `property` echoes the input,
// `contributions` is the per-feature breakdown, `estimated_at` a backend
// timestamp. Result state and history entries both store this shape.
export interface Estimate {
  label: string;
  property: PropertyFeatures;
  predicted_price: number;
  currency: string;
  contributions: Contribution[];
  intercept: number;
  estimated_at: string;
}

// One row of the market table: the seven PropertyFeatures fields plus id
// and the actual price.
export interface PropertyRow extends PropertyFeatures {
  id: number;
  price: number;
}

// One grouped-statistics row (e.g. "3 bedrooms: 15 properties, avg $x").
// The [key: string] index signature allows the extra field whose name
// differs per grouping (bedrooms / band / decade).
export interface GroupStat {
  count: number;
  average_price: number;
  [key: string]: string | number;
}

// Response shape of GET /api/market/stats: headline KPIs plus the three
// grouping arrays; this is MarketApp's stats state.
export interface MarketStats {
  count: number;
  average_price: number;
  median_price: number;
  min_price: number;
  max_price: number;
  average_price_per_sqft: number;
  average_square_footage: number;
  by_bedrooms: GroupStat[];
  by_school_band: GroupStat[];
  by_decade: GroupStat[];
}

// Response shape of GET /api/model-info. coefficients/metrics are
// Record<string, number> maps read by the home page metrics card.
export interface ModelInfo {
  model_type: string;
  features: string[];
  intercept: number;
  coefficients: Record<string, number>;
  metrics: Record<string, number>;
  training_rows: number;
  notes: string;
}

// Field name to display label. Record<keyof PropertyFeatures, string>
// requires exactly the seven fields — none missing, none extra. Forms and
// tables use it to render e.g. square_footage as "Square footage (sq ft)",
// and Object.keys(FEATURE_LABELS) doubles as the canonical field list.
export const FEATURE_LABELS: Record<keyof PropertyFeatures, string> = {
  square_footage: "Square footage (sq ft)",
  bedrooms: "Bedrooms",
  bathrooms: "Bathrooms",
  year_built: "Year built",
  lot_size: "Lot size (sq ft)",
  distance_to_city_center: "Distance to city center (miles)",
  school_rating: "School rating (0-10)",
};

// Formats a number as a US dollar string (250880 → "$250,880"); passed as a
// prop to charts and called directly throughout the UI.
export function formatPrice(value: number): string {
  return value.toLocaleString("en-US", {
    style: "currency",
    currency: "USD",
    maximumFractionDigits: 0,
  });
}
