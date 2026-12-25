/*
 * Property - data model (DTO, data transfer object) for one house.
 *
 * Layer: none. This type defines the shape of the data passed between
 * layers: the repository builds Property objects from the CSV, the service
 * filters and aggregates them, the controller serialises them to JSON, and
 * what-if requests arrive as Property objects before being processed.
 *
 * One row, three representations (CSV row = Property = JSON object):
 *   CSV:  1,1250,2,1,1985,5200,3.2,7.1,185000
 *   JSON: {"id":1,"square_footage":1250.0,"bedrooms":2,"bathrooms":1.0,
 *          "year_built":1985,"lot_size":5200.0,
 *          "distance_to_city_center":3.2,"school_rating":7.1,
 *          "price":185000.0}
 */
package com.example.market;

import com.fasterxml.jackson.annotation.JsonProperty;
import jakarta.validation.constraints.DecimalMax;
import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.Positive;

/** One row of the housing dataset. JSON names match the dataset columns. */
// A record (Java 16+) is a class that only holds data. For each component
// in the parentheses the compiler generates:
//   - a private final field (immutable once created),
//   - an accessor method with the same name, e.g. p.bedrooms(), p.price()
//     (note the parentheses - it is a method call, not field access),
//   - the constructor new Property(id, squareFootage, ...), plus
//     equals/hashCode/toString.
// There are no hand-written getters; values are read via p.<component>().
//
// @JsonProperty("...") tells Jackson (Spring Boot's default JSON library)
// that the camelCase Java name squareFootage is called square_footage in
// JSON. It applies in both directions:
//   in:  request JSON {"square_footage":1850} -> Property.squareFootage
//   out: Property.squareFootage -> response JSON {"square_footage":1850.0}
//
// The validation annotations @Positive / @Min / @Max / @DecimalMin /
// @DecimalMax declare the legal range of each field. They do not check
// anything by themselves: only when a controller parameter is marked
// @Valid does the framework verify every field as the request arrives,
// rejecting invalid input with HTTP 400 before the method body runs.
// (The FastAPI equivalent is Pydantic's Field(gt=0, le=20000).)
//
// Why Integer/Double for some fields and int/double for others:
//   Integer id and Double price are wrapper types and may be null. A
//   what-if request carries no id and no price (the price is what we are
//   predicting), so those two must be allowed to be absent.
//   The remaining seven are primitive int/double and cannot be null,
//   because they are the seven features the model requires.
public record Property(
        @JsonProperty("id") Integer id,
        @JsonProperty("square_footage") @Positive @DecimalMax("20000") double squareFootage,
        @JsonProperty("bedrooms") @Min(0) @Max(20) int bedrooms,
        @JsonProperty("bathrooms") @Positive @DecimalMax("20") double bathrooms,
        @JsonProperty("year_built") @Min(1800) @Max(2100) int yearBuilt,
        @JsonProperty("lot_size") @Positive @DecimalMax("200000") double lotSize,
        @JsonProperty("distance_to_city_center") @DecimalMin("0") @DecimalMax("200") double distanceToCityCenter,
        @JsonProperty("school_rating") @DecimalMin("0") @DecimalMax("10") double schoolRating,
        @JsonProperty("price") Double price
) {
    // Records may declare their own methods. This one computes the price
    // per square foot. price and squareFootage are this object's own
    // components (inside a record method they can be named directly,
    // equivalent to this.price). The ternary returns 0 when price is null
    // (a property awaiting prediction) or the area is 0, avoiding a
    // NullPointerException and division by zero.
    public double pricePerSquareFoot() {
        return price == null || squareFootage == 0 ? 0 : price / squareFootage;
    }
}
