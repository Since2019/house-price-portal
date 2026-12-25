/*
 * PropertyRepository - repository layer.
 *
 * Layer: the bottom one. It only answers "where does the data come from"
 * and contains no business logic. This project has no database; the data
 * is a CSV file with 50 labelled houses, so this class reads the CSV into
 * memory at startup and hands it to whoever asks.
 *
 * Data flow: CSV file (one text line per house) -> parse() -> Property
 * objects -> List<Property> stored in the properties field -> findAll()
 * returns it to the service.
 *
 * If a real database replaces the CSV later, only this class changes
 * (to run SQL); the service and controller stay untouched. That is the
 * point of layering.
 */
package com.example.market;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.core.io.ClassPathResource;
import org.springframework.stereotype.Repository;

import java.io.BufferedReader;
import java.io.IOException;
import java.io.InputStream;
import java.io.InputStreamReader;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.List;

/**
 * Loads the labelled housing dataset once at startup. In docker compose the
 * shared /data volume is used (DATASET_PATH); standalone runs fall back to
 * the CSV bundled on the classpath, so the jar works on its own.
 */
// @Repository is a stereotype annotation: it tells the framework "this is
// a repository component - create an instance and keep it in the
// container". Exactly one instance exists for the whole application (a
// singleton); any constructor that declares a need for it receives that
// instance. @Service, @Component and @RestController are the same kind of
// label - they differ only in the role they signal within the layers.
@Repository
public class PropertyRepository {

    // final = assigned once. The data is loaded at startup and never
    // modified afterwards. List<Property> is a list of Property; the angle
    // brackets carry the element type (generics).
    private final List<Property> properties;

    // Constructor injection: this constructor is not called by our code.
    // The framework calls it when creating the bean and supplies the
    // argument. Where datasetPath comes from:
    //   @Value("${dataset.path:}") reads dataset.path from
    //   application.properties; the empty string after the colon is the
    //   default when the key is absent.
    //   application.properties sets dataset.path=${DATASET_PATH:}, which
    //   in turn reads the DATASET_PATH environment variable.
    //   Docker compose sets DATASET_PATH=/data/house_price_dataset.csv;
    //   a plain local run leaves it empty and takes the else branch below.
    // throws IOException: reading the file can fail, and that failure is
    // allowed to propagate - if the data cannot be loaded, the application
    // should fail at startup rather than run with no data.
    public PropertyRepository(@Value("${dataset.path:}") String datasetPath) throws IOException {
        // Local variable: a byte input stream. Exactly one of the two
        // branches assigns it - an external file or the bundled resource.
        InputStream in;
        if (datasetPath != null && !datasetPath.isBlank() && Files.exists(Path.of(datasetPath))) {
            // Branch 1: an external path is configured and exists (the
            // docker compose setup, reading the shared /data volume so all
            // services see the same dataset).
            in = Files.newInputStream(Path.of(datasetPath));
        } else {
            // Branch 2: the CSV packaged on the classpath (inside the jar),
            // so the jar also runs standalone.
            in = new ClassPathResource("house_price_dataset.csv").getInputStream();
        }
        // Try-with-resources: the reader in parentheses is closed
        // automatically. BufferedReader wraps the byte stream for line-by-
        // line text reading; UTF-8 is the decoding charset.
        try (BufferedReader reader = new BufferedReader(new InputStreamReader(in, StandardCharsets.UTF_8))) {
            // Stream pipeline, one line at a time:
            //   reader.lines()          all text lines, Stream<String>
            //   .skip(1)                drop the header row of column names
            //   .filter(line -> ...)    drop blank lines (a lambda)
            //   .map(PropertyRepository::parse)
            //                           each line -> one Property; :: is a
            //                           method reference, equivalent to
            //                           line -> parse(line)
            //   .toList()               collect into List<Property>
            this.properties = reader.lines()
                    .skip(1) // header
                    .filter(line -> !line.isBlank())
                    .map(PropertyRepository::parse)
                    .toList();
        }
    }

    // Parses one CSV line into a Property. static means it belongs to the
    // class rather than an instance, which is why it can be referenced as
    // PropertyRepository::parse above. The line argument comes from the
    // .map step and looks like:
    //   "1,1250,2,1,1985,5200,3.2,7.1,185000"
    private static Property parse(String line) {
        // split(",") cuts on commas, producing a String array:
        // c[0]="1", c[1]="1250", ..., c[8]="185000" - all still strings.
        String[] c = line.split(",");
        // The record constructor's parameter order must match the component
        // order declared in Property. Each token is trimmed, then converted
        // with parseInt/parseDouble.
        return new Property(
                Integer.parseInt(c[0].trim()),
                Double.parseDouble(c[1].trim()),
                Integer.parseInt(c[2].trim()),
                Double.parseDouble(c[3].trim()),
                Integer.parseInt(c[4].trim()),
                Double.parseDouble(c[5].trim()),
                Double.parseDouble(c[6].trim()),
                Double.parseDouble(c[7].trim()),
                Double.parseDouble(c[8].trim()));
    }

    // The single public operation: return all 50 properties. The field
    // itself is returned rather than a copy - Property is immutable and
    // the list produced by toList() is unmodifiable, so callers cannot
    // change the data.
    public List<Property> findAll() {
        return properties;
    }
}
