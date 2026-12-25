/*
 * MarketController - controller layer.
 *
 * Layer: the outermost one, facing HTTP directly. It has exactly three
 * jobs:
 *   1) Receive: turn URL query parameters / request-body JSON into Java
 *      objects (done automatically by the framework via @RequestParam /
 *      @RequestBody).
 *   2) Delegate: call the service / ML client to do the work; no business
 *      logic lives here.
 *   3) Respond: hand the returned Map/List to the framework, which
 *      serialises it to JSON automatically.
 *
 * Five endpoints:
 *   GET  /api/market/health      health check
 *   GET  /api/market/stats       aggregate statistics (filterable)
 *   GET  /api/market/properties  filtered + sorted property rows
 *   POST /api/market/what-if     base vs scenario model prediction
 *   GET  /api/market/export.csv  CSV file export
 *
 * FastAPI analogy: @RestController is roughly an APIRouter and
 * @GetMapping("/health") is roughly @app.get("/health") - both register a
 * method as an HTTP endpoint.
 */
package com.example.market;

import jakarta.validation.Valid;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.CrossOrigin;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * App 2 backend (Java): Property Market Analysis REST API.
 *
 *   GET  /api/market/health       health + ML reachability
 *   GET  /api/market/stats        aggregate statistics (filterable, cached)
 *   GET  /api/market/properties   filtered + sorted property rows (cached)
 *   POST /api/market/what-if      base vs scenario prediction via the ML model
 *   GET  /api/market/export.csv   CSV export of the filtered rows
 */
// @RestController combines @Controller and @ResponseBody:
//   1) this is a controller component; the framework creates a singleton
//      and keeps it in the container;
//   2) each method's return value is the response body itself - the
//      framework serialises Map/List/record to JSON with Jackson, so
//      there is no manual serialisation and no view-template name.
// @RequestMapping("/api/market") is the class-level path prefix; every
// endpoint URL starts with /api/market and the method-level @GetMapping
// appends the rest.
// @CrossOrigin(origins = "*") enables CORS (Cross-Origin Resource
// Sharing). The portal runs on localhost:3000 and this service on 8080;
// a different port already counts as cross-origin and browsers block it
// by default. "*" allows any origin - acceptable for an interview
// project, but production should pin it to specific domains.
@RestController
@RequestMapping("/api/market")
@CrossOrigin(origins = "*")
public class MarketController {

    // Three declared dependencies: business logic from service, model
    // calls from mlClient, dataset row count from repository.
    // final = fixed after injection.
    private final MarketService service;
    private final MlClient mlClient;
    private final PropertyRepository repository;

    // Constructor injection: when the framework creates this bean it reads
    // the three constructor parameter types and passes the matching
    // singletons from the container - our code never news them. That is
    // dependency injection: the class declares what it needs and the
    // framework supplies it. With a single constructor, no @Autowired is
    // needed; the framework recognises it automatically.
    public MarketController(MarketService service, MlClient mlClient,
                            PropertyRepository repository) {
        this.service = service;
        this.mlClient = mlClient;
        this.repository = repository;
    }

    // WhatIfRequest: the request-body shape of the what-if endpoint (a
    // record nested in this class). The frontend sends:
    //   {"base":     {7 features...},
    //    "scenario": {7 features...}}
    // base is the reference house, scenario the modified one; each becomes
    // a Property (id/price absent, hence null). @Valid on the components
    // makes validation descend into base/scenario and check every field
    // against the range annotations on Property.
    public record WhatIfRequest(@Valid Property base, @Valid Property scenario) {
    }

    // Helper: packs the seven loose filter parameters into the Filters
    // object the service expects. stats/properties/exportCsv all need
    // this step, so it is factored out. Arguments are passed through
    // unchanged from whichever endpoint calls it.
    private MarketService.Filters filters(Integer minBedrooms, Integer maxBedrooms,
                                          Double minPrice, Double maxPrice,
                                          Double minSchoolRating, Double maxDistance,
                                          Integer minYearBuilt) {
        return new MarketService.Filters(minBedrooms, maxBedrooms, minPrice, maxPrice,
                minSchoolRating, maxDistance, minYearBuilt);
    }

    // @GetMapping("/health") registers the method below as
    // GET /api/market/health (class prefix + this path). The framework
    // routes incoming requests by method + path to health() and converts
    // the returned Map to JSON. Response shape:
    //   {"status":"ok","dataset_rows":50,"ml_service_reachable":true}
    @GetMapping("/health")
    public Map<String, Object> health() {
        // Map.of(key, value, key, value, ...) builds a Map in one call.
        // dataset_rows is counted live via repository.findAll().size();
        // ml_service_reachable is probed live via mlClient.reachable().
        return Map.of(
                "status", "ok",
                "dataset_rows", repository.findAll().size(),
                "ml_service_reachable", mlClient.reachable());
    }

    // GET /api/market/stats?minBedrooms=3&maxPrice=300000
    // @RequestParam takes the value from the URL query string (the part
    // after ?). The framework matches by parameter name and converts the
    // type automatically: "3" becomes Integer 3. required = false makes
    // the parameter optional; when absent the framework passes null,
    // which is exactly the Filters convention "null = do not filter".
    // All seven arguments are extracted and injected by the framework;
    // the body only packs and delegates - the statistics are computed in
    // service.stats(). See that method for the response shape.
    @GetMapping("/stats")
    public Map<String, Object> stats(
            @RequestParam(required = false) Integer minBedrooms,
            @RequestParam(required = false) Integer maxBedrooms,
            @RequestParam(required = false) Double minPrice,
            @RequestParam(required = false) Double maxPrice,
            @RequestParam(required = false) Double minSchoolRating,
            @RequestParam(required = false) Double maxDistance,
            @RequestParam(required = false) Integer minYearBuilt) {
        return service.stats(filters(minBedrooms, maxBedrooms, minPrice, maxPrice,
                minSchoolRating, maxDistance, minYearBuilt));
    }

    // GET /api/market/properties?minBedrooms=4&sortBy=price&direction=desc
    // The first seven parameters work as above. The two extra ones carry
    // defaultValue: when the URL omits sortBy the framework fills in
    // "price", and "asc" for direction, so neither is ever null.
    // Response shape:
    //   {"properties":[{one house as JSON}, ...],"count":15}
    // Each Property is serialised using its @JsonProperty names.
    @GetMapping("/properties")
    public Map<String, Object> properties(
            @RequestParam(required = false) Integer minBedrooms,
            @RequestParam(required = false) Integer maxBedrooms,
            @RequestParam(required = false) Double minPrice,
            @RequestParam(required = false) Double maxPrice,
            @RequestParam(required = false) Double minSchoolRating,
            @RequestParam(required = false) Double maxDistance,
            @RequestParam(required = false) Integer minYearBuilt,
            @RequestParam(defaultValue = "price") String sortBy,
            @RequestParam(defaultValue = "asc") String direction) {
        // rows: the filtered, sorted selection from service.filter().
        List<Property> rows = service.filter(
                filters(minBedrooms, maxBedrooms, minPrice, maxPrice,
                        minSchoolRating, maxDistance, minYearBuilt),
                sortBy, direction);
        return Map.of("properties", rows, "count", rows.size());
    }

    // POST /api/market/what-if; request body as documented on
    // WhatIfRequest. @RequestBody takes the argument from the request
    // body: the framework parses the JSON into a WhatIfRequest with
    // Jackson before calling. @Valid then validates it, descending into
    // base/scenario field by field; invalid input gets HTTP 400 from the
    // framework and the body never runs. The request variable therefore
    // comes from the framework - we declare the shape, it fills it in.
    // Response shape:
    //   {"base_price":250880.0,"scenario_price":285000.0,
    //    "delta":34120.0,"delta_percent":13.6,"currency":"USD"}
    @PostMapping("/what-if")
    public Map<String, Object> whatIf(@Valid @RequestBody WhatIfRequest request) {
        // Base and scenario go to ml-api in one batch call, saving a round
        // trip. request.base() is a record accessor. prices comes back
        // from MlClient in the same order as the input.
        List<Double> prices = mlClient.predictBatch(List.of(request.base(), request.scenario()));
        double base = prices.get(0);
        double scenario = prices.get(1);
        // LinkedHashMap keeps insertion order, so the JSON fields read in
        // a sensible sequence.
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("base_price", base);
        out.put("scenario_price", scenario);
        // Delta rounded to two decimals: scale by 100, round, scale back.
        out.put("delta", Math.round((scenario - base) * 100.0) / 100.0);
        // Percentage change: (delta / base) x 100, also to two decimals
        // (hence x10000 then /100). The ternary yields 0 when base is 0,
        // guarding against division by zero.
        out.put("delta_percent", base == 0 ? 0
                : Math.round((scenario - base) / base * 10000.0) / 100.0);
        out.put("currency", "USD");
        return out;
    }

    // GET /api/market/export.csv?minBedrooms=3
    // produces = "text/csv" declares that the response is CSV text rather
    // than JSON. The return type ResponseEntity<String> wraps the body
    // when response headers and status need explicit control; plain JSON
    // endpoints do not need it.
    @GetMapping(value = "/export.csv", produces = "text/csv")
    public ResponseEntity<String> exportCsv(
            @RequestParam(required = false) Integer minBedrooms,
            @RequestParam(required = false) Integer maxBedrooms,
            @RequestParam(required = false) Double minPrice,
            @RequestParam(required = false) Double maxPrice,
            @RequestParam(required = false) Double minSchoolRating,
            @RequestParam(required = false) Double maxDistance,
            @RequestParam(required = false) Integer minYearBuilt) {
        // Reuses service.filter() for the selection, always exported in
        // ascending price order.
        List<Property> rows = service.filter(
                filters(minBedrooms, maxBedrooms, minPrice, maxPrice,
                        minSchoolRating, maxDistance, minYearBuilt),
                "price", "asc");
        // StringBuilder is the mutable string accumulator; appending in a
        // loop beats repeated + concatenation. It starts with the header
        // row of column names; \n is a newline.
        StringBuilder csv = new StringBuilder(
                "id,square_footage,bedrooms,bathrooms,year_built,lot_size,"
                        + "distance_to_city_center,school_rating,price\n");
        // Enhanced for loop: one CSV line per property. String.format
        // fills the format string: %d integer, %s any value as string,
        // %n platform newline. p.id() etc. are record accessors.
        for (Property p : rows) {
            csv.append(String.format("%d,%s,%d,%s,%d,%s,%s,%s,%s%n",
                    p.id(), p.squareFootage(), p.bedrooms(), p.bathrooms(),
                    p.yearBuilt(), p.lotSize(), p.distanceToCityCenter(),
                    p.schoolRating(), p.price()));
        }
        // Assemble the response fluently: status 200 (ok) + headers +
        // body. Content-Disposition: attachment; filename="properties.csv"
        // tells the browser to download it as a file with that name;
        // without it the browser would display the CSV as plain text.
        return ResponseEntity.ok()
                .header(HttpHeaders.CONTENT_DISPOSITION,
                        "attachment; filename=\"properties.csv\"")
                .contentType(MediaType.parseMediaType("text/csv"))
                .body(csv.toString());
    }
}
