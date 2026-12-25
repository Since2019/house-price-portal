/*
 * MarketService - service layer (business logic).
 *
 * Layer: the middle one. Above it sits the controller, which hands over
 * the filter criteria; below it the repository, which supplies all 50
 * properties. This class does exactly two things:
 *   filter() - select properties by criteria and sort them
 *   stats()  - aggregate statistics over the selection (mean, median,
 *              breakdowns)
 * It knows nothing about HTTP: no requests, no JSON. Inputs are Java
 * objects (Filters), outputs are Java objects (List / Map); conversion to
 * JSON happens automatically on the controller side.
 *
 * Both methods are cached: the dataset is static, so recomputing the same
 * criteria would be pure waste. The first call computes and stores the
 * result; later calls with identical arguments return the stored value.
 */
package com.example.market;

import org.springframework.cache.annotation.Cacheable;
import org.springframework.stereotype.Service;

import java.util.ArrayList;
import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.TreeMap;

/**
 * Aggregate statistics and segment filtering over the housing dataset.
 * Results are cached (the dataset is static), which is the performance
 * optimisation asked for in the brief; the first call computes, later
 * identical calls are served from the cache.
 */
// @Service tells the framework "this is a service-layer component; create
// a singleton and keep it in the container". The mechanism is identical
// to @Repository/@Component - only the signalled role differs.
@Service
public class MarketService {

    // Declared dependency: this class needs the repository to work.
    // final guarantees it is not swapped after injection.
    private final PropertyRepository repository;

    // Constructor injection, the core form of dependency injection: our
    // code never writes new MarketService(...). When the framework creates
    // this bean it sees the constructor needs a PropertyRepository and
    // passes the already-created instance from the container. The
    // repository argument therefore comes from the framework. Classes
    // declare what they need without caring how it is built, and tests can
    // substitute a fake repository.
    public MarketService(PropertyRepository repository) {
        this.repository = repository;
    }

    // Filters: the shape of the filter criteria (a record, like Property).
    // All seven fields are wrapper types because every criterion is
    // optional: null means "not supplied, do not filter on it". The
    // controller collects the URL query parameters
    // (?minBedrooms=3&maxPrice=300000) and assembles a Filters to pass in.
    public record Filters(Integer minBedrooms, Integer maxBedrooms,
                          Double minPrice, Double maxPrice,
                          Double minSchoolRating, Double maxDistance,
                          Integer minYearBuilt) {
        // matches: does property p satisfy every criterion? Each line
        // follows the same pattern: (criterion == null || p satisfies it).
        // An absent criterion makes its line trivially true; a supplied
        // one must actually hold. The seven lines are joined with &&
        // (logical AND), so all must pass. p.bedrooms() etc. are record
        // accessors; bare names like minBedrooms refer to this Filters
        // object's own components.
        boolean matches(Property p) {
            return (minBedrooms == null || p.bedrooms() >= minBedrooms)
                    && (maxBedrooms == null || p.bedrooms() <= maxBedrooms)
                    && (minPrice == null || p.price() >= minPrice)
                    && (maxPrice == null || p.price() <= maxPrice)
                    && (minSchoolRating == null || p.schoolRating() >= minSchoolRating)
                    && (maxDistance == null || p.distanceToCityCenter() <= maxDistance)
                    && (minYearBuilt == null || p.yearBuilt() >= minYearBuilt);
        }
    }

    // @Cacheable("properties") is the caching annotation. The framework
    // wraps this class in a proxy: each call first looks up
    // "method + arguments" in the cache and returns the stored result on a
    // hit without executing the body; on a miss the body runs and its
    // result is stored in the cache region named "properties".
    // Prerequisites: @EnableCaching on the application class, and calls
    // must come from outside the class (self-invocation bypasses the
    // proxy). Here the controller always calls in, so caching applies.
    // Arguments: filters is assembled by the controller; sortBy/direction
    // are query parameters whose defaults ("price"/"asc") are declared in
    // the controller.
    @Cacheable("properties")
    public List<Property> filter(Filters filters, String sortBy, String direction) {
        // A Comparator is the rule object deciding which of two properties
        // sorts first. The switch expression picks the rule by sortBy:
        // Comparator.comparingDouble(Property::squareFootage) means
        // "compare by the value of squareFootage()", where
        // Property::squareFootage is a method reference passing the
        // accessor as a function. A null sortBy is first replaced with
        // "price" by the ternary, and unknown values fall through to the
        // default, also price.
        Comparator<Property> comparator = switch (sortBy == null ? "price" : sortBy) {
            case "square_footage" -> Comparator.comparingDouble(Property::squareFootage);
            case "bedrooms" -> Comparator.comparingInt(Property::bedrooms);
            case "year_built" -> Comparator.comparingInt(Property::yearBuilt);
            case "school_rating" -> Comparator.comparingDouble(Property::schoolRating);
            case "distance_to_city_center" -> Comparator.comparingDouble(Property::distanceToCityCenter);
            default -> Comparator.comparingDouble(Property::price);
        };
        // direction "desc" reverses the comparator (descending order).
        // equalsIgnoreCase compares strings case-insensitively. Writing
        // "desc".equalsIgnoreCase(direction) rather than the reverse keeps
        // it safe when direction is null.
        if ("desc".equalsIgnoreCase(direction)) {
            comparator = comparator.reversed();
        }
        // Pipeline: all properties -> keep matches -> sort -> collect.
        // filters::matches is a method reference feeding each property to
        // the matches test.
        return repository.findAll().stream()
                .filter(filters::matches)
                .sorted(comparator)
                .toList();
    }

    // stats: aggregate statistics as a Map whose shape is the final JSON:
    //   {"count":15,"average_price":374000.0,"median_price":...,
    //    "min_price":...,"max_price":...,
    //    "average_price_per_sqft":...,"average_square_footage":...,
    //    "by_bedrooms":[{"bedrooms":"3","count":..,"average_price":..}],
    //    "by_school_band":[{"band":"8-9","count":..,"average_price":..}],
    //    "by_decade":[{"decade":"1990s","count":..,"average_price":..}]}
    // Also cached, in the "stats" region, keyed by the filters argument.
    @Cacheable("stats")
    public Map<String, Object> stats(Filters filters) {
        // The filtered selection; rows feeds every calculation below.
        List<Property> rows = repository.findAll().stream().filter(filters::matches).toList();
        // LinkedHashMap preserves insertion order, so JSON fields appear in
        // the order they are put here - easier for humans to read.
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("count", rows.size());
        if (rows.isEmpty()) {
            // Nothing matched: zeros and empty breakdowns, returned early.
            // Without this, prices.get(0) below would be out of bounds.
            out.put("average_price", 0);
            out.put("median_price", 0);
            out.put("min_price", 0);
            out.put("max_price", 0);
            out.put("average_price_per_sqft", 0);
            out.put("average_square_footage", 0);
            out.put("by_bedrooms", List.of());
            out.put("by_school_band", List.of());
            out.put("by_decade", List.of());
            return out;
        }
        // Prices of the selection, sorted ascending.
        // map(Property::price) replaces each property with its price.
        List<Double> prices = rows.stream().map(Property::price).sorted().toList();
        // In a sorted list the first element is the minimum and the last
        // the maximum. round() (bottom of this class) keeps two decimals.
        out.put("average_price", round(avg(prices)));
        out.put("median_price", round(median(prices)));
        out.put("min_price", round(prices.get(0)));
        out.put("max_price", round(prices.get(prices.size() - 1)));
        // mapToDouble turns each property into a double stream; average()
        // takes the mean and orElse(0) covers the empty-stream case (it
        // cannot happen here, but the return type requires handling it).
        out.put("average_price_per_sqft",
                round(rows.stream().mapToDouble(Property::pricePerSquareFoot).average().orElse(0)));
        out.put("average_square_footage",
                round(rows.stream().mapToDouble(Property::squareFootage).average().orElse(0)));
        // Three breakdowns, all delegated to the generic group() below.
        // They differ only in the grouping rule (second argument) and the
        // key name for the group label (third argument):
        //   by_bedrooms    by bedroom count, key "bedrooms"
        //   by_school_band by school-rating band, key "band"
        //   by_decade      by construction decade, key "decade";
        //                  (yearBuilt / 10 * 10) truncates via integer
        //                  division: 1998 / 10 = 199, * 10 = 1990, then
        //                  + "s" gives "1990s"
        out.put("by_bedrooms", group(rows, p -> String.valueOf(p.bedrooms()), "bedrooms"));
        out.put("by_school_band", group(rows, MarketService::schoolBand, "band"));
        out.put("by_decade", group(rows, p -> (p.yearBuilt() / 10 * 10) + "s", "decade"));
        return out;
    }

    // schoolBand: buckets a school rating into a band label, e.g. 8.2 ->
    // "8-9". static because it depends on no instance state - a pure
    // function - so it can be passed to group() as the method reference
    // MarketService::schoolBand.
    private static String schoolBand(Property p) {
        if (p.schoolRating() < 7) return "Below 7";
        if (p.schoolRating() < 8) return "7-8";
        if (p.schoolRating() < 9) return "8-9";
        return "9+";
    }

    // KeyFn: a single-method interface (a functional interface). It lets
    // group() accept any grouping rule: callers pass a lambda (p -> ...) or
    // a method reference (MarketService::schoolBand), as long as the shape
    // is "Property in, String out".
    private interface KeyFn { String key(Property p); }

    // group: generic breakdown statistics. Arguments:
    //   rows  the properties to group (the filtered selection from stats())
    //   fn    the grouping rule (lambda/method reference from stats())
    //   label the key name for the group label, e.g. "bedrooms"
    // Returns: [{"bedrooms":"3","count":20,"average_price":260000.0}, ...]
    private static List<Map<String, Object>> group(List<Property> rows, KeyFn fn, String label) {
        // buckets: group name -> properties in that group. TreeMap keeps
        // keys in natural order, so "1990s" precedes "2000s".
        Map<String, List<Property>> buckets = new TreeMap<>();
        for (Property p : rows) {
            // computeIfAbsent creates the bucket list on first sight of a
            // group name, then the property is added - one line instead of
            // an if-check. fn.key(p) invokes the supplied grouping rule.
            buckets.computeIfAbsent(fn.key(p), k -> new ArrayList<>()).add(p);
        }
        List<Map<String, Object>> out = new ArrayList<>();
        // Assemble one result Map per bucket:
        //   {label: group name, "count": group size,
        //    "average_price": group mean price}
        buckets.forEach((key, bucket) -> {
            Map<String, Object> row = new LinkedHashMap<>();
            row.put(label, key);
            row.put("count", bucket.size());
            row.put("average_price",
                    round(bucket.stream().mapToDouble(Property::price).average().orElse(0)));
            out.add(row);
        });
        return out;
    }

    // avg: mean of the values. mapToDouble(Double::doubleValue) converts
    // List<Double> into a primitive double stream for average().
    private static double avg(List<Double> values) {
        return values.stream().mapToDouble(Double::doubleValue).average().orElse(0);
    }

    // median: the middle value. The argument must already be sorted (the
    // caller guarantees this). Odd n takes the centre element; even n
    // averages the two centre elements. % is the remainder operator, so
    // n % 2 == 1 means n is odd.
    private static double median(List<Double> sorted) {
        int n = sorted.size();
        return n % 2 == 1 ? sorted.get(n / 2) : (sorted.get(n / 2 - 1) + sorted.get(n / 2)) / 2;
    }

    // round: two decimal places - scale by 100, round to an integer, scale
    // back. Math.round returns long; dividing by 100.0 (with the decimal
    // point) yields a double.
    private static double round(double v) {
        return Math.round(v * 100.0) / 100.0;
    }
}
