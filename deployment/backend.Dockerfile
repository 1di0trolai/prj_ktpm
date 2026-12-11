# Biên dịch API Spring Boot và tạo ảnh chạy Java bằng tài khoản không có quyền quản trị.
FROM maven:3.9.11-eclipse-temurin-21 AS build
WORKDIR /build
COPY backend/pom.xml ./pom.xml
RUN mvn -B -DskipTests dependency:go-offline
COPY backend/src ./src
RUN mvn -B -DskipTests package

FROM eclipse-temurin:21-jre-jammy
WORKDIR /app
RUN groupadd --system bluemoon && useradd --system --gid bluemoon bluemoon
COPY --from=build /build/target/*.jar /app/app.jar
USER bluemoon
ENV SERVER_ADDRESS=0.0.0.0
EXPOSE 8080
ENTRYPOINT ["java", "-jar", "/app/app.jar"]
