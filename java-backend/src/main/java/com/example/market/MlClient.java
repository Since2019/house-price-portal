/*
 * MlClient - client for the external ML model service.
 *
 * Layer: alongside the repository, both deal with the outside world. The
 * repository reads local data; this class calls another service (the
 * Task 1 ml-api) over HTTP. The controller never sends HTTP itself - it
 * calls methods here, and all HTTP details are encapsulated in this class.
 *
 * Contract with ml-api:
 *   Request:  POST {baseUrl}/predict/batch
 *             {"instances":[{7 features}, {7 features}]}
 *   Response: {"predictions":[{"predicted_price":250880.0,...}, {...}],
 *              "count":2}
 *   This class extracts each predicted_price and returns List<Double>.
 */
package com.example.market;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Component;
import org.springframework.web.client.RestClient;
import org.springframework.web.client.RestClientException;
import org.springframework.web.server.ResponseStatusException;

import java.util.List;
import java.util.Map;

/** Client for the Task 1 ML model container. */
// @Component is the generic stereotype annotation: it tells the framework
// to create and manage a singleton instance of this class. The class
// belongs to none of the Controller/Service/Repository layers, so it gets
// the generic label; semantically it is simply an external-service client.
@Component
public class MlClient {

    // RestClient is Spring 6's HTTP client. baseUrl is the ml-api root
    // address, e.g. http://ml-api:8000 under compose or
    // http://localhost:8000 for a local run. Both fields are final: set in
    // the constructor, never changed afterwards.
    private final RestClient restClient;
    private final String baseUrl;

    // Constructor injection with @Value (the same pattern as
    // PropertyRepository): the baseUrl argument is supplied by the
    // framework from ml.api.url in application.properties, which is set to
    // ${ML_API_URL:http://localhost:8000} - the ML_API_URL environment
    // variable when present, localhost:8000 otherwise.
    public MlClient(@Value("${ml.api.url}") String baseUrl) {
        // Strip one possible trailing slash so paths never join into a
        // double slash like http://ml-api:8000//predict/batch.
        // "$" in the regex means end of string.
        this.baseUrl = baseUrl.replaceAll("/$", "");
        // RestClient.create(root) - later requests only need relative paths.
        this.restClient = RestClient.create(this.baseUrl);
    }

    /** Score base + scenario in one batch call to the model. */
    // @SuppressWarnings("unchecked") silences the compiler warning for the
    // cast below (Object to List<Map<...>> cannot be verified statically;
    // the ml-api response shape is known, so the risk is accepted).
    // The properties argument comes from the controller's whatIf(): always
    // two houses, [base, scenario]. The returned prices are in the same
    // order, so prices.get(0) corresponds to base.
    @SuppressWarnings("unchecked")
    public List<Double> predictBatch(List<Property> properties) {
        // Step 1: convert List<Property> into the JSON shape to send. Each
        // house becomes a Map keyed by the snake_case names ml-api expects,
        // with values read through the record accessors. Only the seven
        // features are sent - no id, and no price, since price is what we
        // are predicting. Resulting shape:
        //   [{"square_footage":1850.0,"bedrooms":3,...},
        //    {"square_footage":2100.0,"bedrooms":4,...}]
        List<Map<String, Object>> instances = properties.stream()
                .map(p -> Map.<String, Object>of(
                        "square_footage", p.squareFootage(),
                        "bedrooms", p.bedrooms(),
                        "bathrooms", p.bathrooms(),
                        "year_built", p.yearBuilt(),
                        "lot_size", p.lotSize(),
                        "distance_to_city_center", p.distanceToCityCenter(),
                        "school_rating", p.schoolRating()))
                .toList();
        try {
            // Step 2: send the HTTP request as a fluent chain:
            //   restClient.post()        start a POST request
            //   .uri("/predict/batch")   path appended to baseUrl
            //   .body(Map.of("instances", instances))
            //                            request body; the framework
            //                            serialises the Map to JSON:
            //                            {"instances":[...]}
            //   .retrieve()              actually send and get the response
            //   .body(Map.class)         parse the response JSON into a Map
            // Response shape:
            //   {"predictions":[{"predicted_price":250880.0,
            //                     "currency":"USD",
            //                     "contributions":[...],
            //                     "intercept":...}, {...}],
            //    "count":2}
            Map<String, Object> response = restClient.post()
                    .uri("/predict/batch")
                    .body(Map.of("instances", instances))
                    .retrieve()
                    .body(Map.class);
            // Step 3: pull the predictions list out of the response Map.
            // Map.get returns Object, so the cast tells the compiler to
            // trust that it is really a List<Map<String, Object>>.
            List<Map<String, Object>> predictions =
                    (List<Map<String, Object>>) response.get("predictions");
            // Step 4: keep only predicted_price from each prediction, as a
            // double. The value is cast to Number (the common supertype of
            // Integer and Double) before doubleValue(), so it works whether
            // the JSON number was written as an integer or a decimal.
            return predictions.stream()
                    .map(p -> ((Number) p.get("predicted_price")).doubleValue())
                    .toList();
        } catch (RestClientException e) {
            // Raised when ml-api is unreachable or returns an error status.
            // It is translated into ResponseStatusException(502): 502 Bad
            // Gateway means "this service is fine, its upstream dependency
            // is not". The framework turns it into an HTTP 502 response
            // with the message, so the controller needs no error handling.
            throw new ResponseStatusException(HttpStatus.BAD_GATEWAY,
                    "ML model service unavailable at " + baseUrl + ": " + e.getMessage());
        }
    }

    // Health probe used by the controller's /health endpoint. Sends
    // GET {baseUrl}/health; returns true when it succeeds and false on
    // failure. The exception is deliberately not propagated: "the probe
    // failed" is the result to report, not an error.
    public boolean reachable() {
        try {
            // toBodilessEntity() asks for the status code only, no body.
            // A 2xx status throws nothing and execution reaches return true;
            // a connection failure or non-2xx status throws
            // RestClientException and lands in the catch block.
            restClient.get().uri("/health").retrieve().toBodilessEntity();
            return true;
        } catch (RestClientException e) {
            return false;
        }
    }
}
