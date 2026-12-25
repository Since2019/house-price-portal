# Build stage
FROM maven:3.9-eclipse-temurin-21 AS build
WORKDIR /build
COPY pom.xml .
RUN mvn -q -B dependency:go-offline
COPY src ./src
RUN mvn -q -B package -DskipTests

# Runtime stage
FROM eclipse-temurin:21-jre
WORKDIR /srv
COPY --from=build /build/target/market-analysis-1.0.0.jar app.jar
EXPOSE 8080
HEALTHCHECK --interval=10s --timeout=3s --retries=5 \
  CMD bash -c '</dev/tcp/localhost/8080'
ENTRYPOINT ["java", "-jar", "app.jar"]
