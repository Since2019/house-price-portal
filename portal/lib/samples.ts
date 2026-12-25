// Static data for the 10 sample properties (the unlabelled rows from the
// assignment workbook), hard-coded here. Not a component and no fetching:
// EstimatorApp imports this as the form's initial values and as the request
// body for scoring all 10 at once. Each item is { label, property }, where
// property holds the seven feature fields exactly as sent to the backend.
import type { PropertyFeatures } from "./types";

/**
 * The 10 unlabelled rows from the workbook (the sheet titled
 * "House Price Dataset") — ready-made inputs to score live.
 */
export const SAMPLE_PROPERTIES: { label: string; property: PropertyFeatures }[] = [
  { label: "Sample 1", property: { square_footage: 1550, bedrooms: 3, bathrooms: 2, year_built: 1997, lot_size: 6800, distance_to_city_center: 4.1, school_rating: 7.6 } },
  { label: "Sample 2", property: { square_footage: 2200, bedrooms: 4, bathrooms: 2.5, year_built: 2008, lot_size: 9600, distance_to_city_center: 7.0, school_rating: 8.8 } },
  { label: "Sample 3", property: { square_footage: 1180, bedrooms: 2, bathrooms: 1, year_built: 1982, lot_size: 5100, distance_to_city_center: 2.5, school_rating: 6.7 } },
  { label: "Sample 4", property: { square_footage: 1870, bedrooms: 3, bathrooms: 2.5, year_built: 2001, lot_size: 7900, distance_to_city_center: 5.5, school_rating: 8.3 } },
  { label: "Sample 5", property: { square_footage: 1430, bedrooms: 3, bathrooms: 1.5, year_built: 1990, lot_size: 6200, distance_to_city_center: 3.3, school_rating: 7.2 } },
  { label: "Sample 6", property: { square_footage: 2300, bedrooms: 4, bathrooms: 3, year_built: 2013, lot_size: 10300, distance_to_city_center: 8.0, school_rating: 9.2 } },
  { label: "Sample 7", property: { square_footage: 1650, bedrooms: 3, bathrooms: 2, year_built: 1999, lot_size: 7100, distance_to_city_center: 4.2, school_rating: 7.8 } },
  { label: "Sample 8", property: { square_footage: 1020, bedrooms: 2, bathrooms: 1, year_built: 1979, lot_size: 4400, distance_to_city_center: 2.0, school_rating: 6.5 } },
  { label: "Sample 9", property: { square_footage: 2100, bedrooms: 4, bathrooms: 2.5, year_built: 2005, lot_size: 9200, distance_to_city_center: 6.8, school_rating: 8.6 } },
  { label: "Sample 10", property: { square_footage: 1350, bedrooms: 3, bathrooms: 1, year_built: 1988, lot_size: 5700, distance_to_city_center: 3.1, school_rating: 7.0 } },
];
