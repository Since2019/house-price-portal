/*
 * MarketApplication - application entry point.
 *
 * Layer: none of Controller / Service / Repository. This is the Spring Boot
 * bootstrap class; its only job is to start the application.
 *
 * The java-backend follows a layered architecture. Requests flow top-down,
 * and each layer only talks to its neighbours:
 *
 *   Browser / portal frontend
 *       |  HTTP requests (JSON)
 *       v
 *   MarketController   Controller layer - receives requests, returns
 *       |              responses, holds no business logic
 *       |
 *       +--> MarketService       Service layer - filtering, statistics
 *       |        |
 *       |        v
 *       |    PropertyRepository  Repository layer - owns data access (CSV)
 *       |
 *       +--> MlClient            Client - calls the external ml-api service
 *
 *   Property           Data model (DTO) - the shape of one house, shared
 *                      by every layer
 *
 * Suggested reading order: Property -> PropertyRepository -> MarketService
 * -> MlClient -> MarketController -> back to this file.
 */
package com.example.market;

import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;
import org.springframework.cache.annotation.EnableCaching;

// @SpringBootApplication combines three annotations (an annotation is a label
// on the code that the framework reads at startup - unlike a comment, which
// the framework ignores):
//   1) @Configuration - this class may provide configuration.
//   2) @EnableAutoConfiguration - Spring Boot inspects the classpath and
//      configures whatever it finds. This project has
//      spring-boot-starter-web in pom.xml, so an embedded Tomcat server and
//      JSON conversion are set up automatically, with no XML configuration.
//   3) @ComponentScan - scans com.example.market and its sub-packages.
//      Every class annotated @RestController / @Service / @Repository /
//      @Component is instantiated by the framework and kept in the IoC
//      container. Those framework-managed objects are called beans.
@SpringBootApplication
// @EnableCaching turns on caching: without it, the @Cacheable annotations in
// MarketService have no effect. Where entries are stored is decided by
// spring.cache.type=simple in application.properties (an in-memory
// ConcurrentHashMap).
@EnableCaching
public class MarketApplication {
    // Standard Java entry point; the JVM starts execution here.
    // args holds the command-line arguments passed at launch.
    public static void main(String[] args) {
        // SpringApplication.run(...) boots the application. Behind the scenes
        // the framework:
        //   1) creates the IoC container, scans for and instantiates every
        //      bean (controllers, services, ...), and wires them together
        //      through constructor parameters (dependency injection - see
        //      the MarketController constructor);
        //   2) reads application.properties (port 8080, ml.api.url, ...);
        //   3) starts the embedded Tomcat server listening on port 8080.
        // MarketApplication.class tells the framework which package to scan.
        SpringApplication.run(MarketApplication.class, args);
    }
}
