/* Kiểm thử tích hợp API, quy tắc nghiệp vụ, quyền truy cập và tính nhất quán khi cập nhật hoặc thu tiền đồng thời. */
package vn.bluemoon;

import static org.junit.jupiter.api.Assertions.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.request;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.math.BigDecimal;
import java.util.*;
import java.util.concurrent.Callable;
import java.util.concurrent.Executors;
import java.util.concurrent.atomic.AtomicInteger;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.HttpMethod;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.core.simple.SimpleJdbcInsert;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.bean.override.mockito.MockitoSpyBean;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;

@SpringBootTest(properties = "debug=false")
@AutoConfigureMockMvc
@ActiveProfiles("test")
class ApiIntegrationTest {
  @Autowired MockMvc mvc;
  @Autowired ObjectMapper json;
  @Autowired JdbcTemplate jdbc;
  @Autowired jakarta.persistence.EntityManagerFactory entityManagers;
  @MockitoSpyBean BusinessService business;
  String token;

  @BeforeEach
  void setup() throws Exception {
    for (String table :
        List.of(
            "utility_readings",
            "utility_batches",
            "utility_meters",
            "utility_tariffs",
            "internet_subscriptions",
            "internet_plans",
            "donations",
            "donation_campaigns",
            "auth_tokens",
            "payments",
            "invoices",
            "fees",
            "residency_events",
            "vehicles",
            "residents",
            "apartments",
            "bm_users")) jdbc.update("delete from " + table);
    token =
        call(
                "POST",
                "/auth/register",
                Map.of(
                    "username",
                    "testadmin",
                    "password",
                    "BlueMoon@123",
                    "fullName",
                    "Quản trị viên",
                    "email",
                    "test@example.com",
                    "registrationCode",
                    "TEST-REGISTRATION"),
                null,
                201)
            .path("token")
            .asText();
  }

  @Test
  void authenticationProfilePasswordAndRevocation() throws Exception {
    call("GET", "/bootstrap", null, null, 401);
    call(
        "POST",
        "/auth/login",
        Map.of("username", "testadmin", "password", "wrong-password"),
        null,
        401);
    String second =
        call(
                "POST",
                "/auth/login",
                Map.of("username", "testadmin", "password", "BlueMoon@123"),
                null,
                200)
            .path("token")
            .asText();
    JsonNode profile =
        call(
            "PUT",
            "/auth/profile",
            Map.of("fullName", "Nguyễn Minh Anh", "email", "minhanh@example.com"),
            token,
            200);
    assertEquals("Nguyễn Minh Anh", profile.path("fullName").asText());
    assertFalse(profile.has("passwordHash"));
    call(
        "PUT",
        "/auth/password",
        Map.of("currentPassword", "BlueMoon@123", "newPassword", "Changed@456"),
        token,
        204);
    call("GET", "/auth/me", null, second, 401);
    call("GET", "/auth/me", null, token, 200);
    call(
        "POST",
        "/auth/login",
        Map.of("username", "testadmin", "password", "BlueMoon@123"),
        null,
        401);
    call(
        "POST",
        "/auth/login",
        Map.of("username", "testadmin", "password", "Changed@456"),
        null,
        200);
    call("POST", "/auth/logout", null, token, 204);
    call("GET", "/auth/me", null, token, 401);
  }

  @Test
  void apartmentCatalogIsFixedAndOnlyOwnershipContactAndStatusCanChange() throws Exception {
    call("POST", "/apartments", apartmentUpdateBody(), token, 405);
    call("POST", "/apartments", apartmentUpdateBody(), null, 401);
    call("PUT", "/apartments/9223372036854775807", apartmentUpdateBody(), token, 404);
    assertEquals(0, jdbc.queryForObject("select count(*) from apartments", Integer.class));
    long existing = apartment("601", "45");
    call("DELETE", "/apartments/" + existing, null, token, 405);
    call("DELETE", "/apartments/" + existing, null, null, 401);
    Map<String, Object> body = new HashMap<>(apartmentUpdateBody());
    body.put("ownerName", "Chủ sở hữu không cư trú");
    body.put("phone", "0987654321");
    body.put("status", "VACANT");
    body.put("code", "9999");
    body.put("floor", 99);
    body.put("area", 200);
    body.put("apartmentType", "PRESIDENTIAL");
    JsonNode updated = call("PUT", "/apartments/" + existing, body, token, 200);
    assertEquals(existing, updated.path("id").asLong());
    assertEquals("601", updated.path("code").asText());
    assertEquals(1, updated.path("floor").asInt());
    money("45", updated.path("area"));
    assertEquals("STANDARD", updated.path("apartmentType").asText());
    assertEquals("Chủ sở hữu không cư trú", updated.path("ownerName").asText());
    assertEquals("0987654321", updated.path("phone").asText());
    assertEquals("VACANT", updated.path("status").asText());
    assertEquals(updated, call("GET", "/apartments", null, token, 200).get(0));
    Map<String, Object> stored = jdbc.queryForMap("select * from apartments where id=?", existing);
    assertEquals("601", stored.get("code"));
    assertEquals(1, ((Number) stored.get("floor")).intValue());
    assertEquals(0, new BigDecimal("45").compareTo((BigDecimal) stored.get("area")));
    assertEquals("STANDARD", stored.get("apartment_type"));
    assertEquals("Chủ sở hữu không cư trú", stored.get("owner_name"));
    assertEquals("0987654321", stored.get("phone"));
    assertEquals("VACANT", stored.get("status"));
    assertEquals(1, jdbc.queryForObject("select count(*) from apartments", Integer.class));
    assertEquals(0, jdbc.queryForObject("select count(*) from residents", Integer.class));
    for (Object invalid : Arrays.asList(null, "UNKNOWN")) {
      body.put("status", invalid);
      call("PUT", "/apartments/" + existing, body, token, 400);
    }
    body.remove("status");
    call("PUT", "/apartments/" + existing, body, token, 400);
    assertEquals(updated, call("GET", "/apartments", null, token, 200).get(0));
  }

  @Test
  void apartmentCodesUseNumericOrderInListsAndBootstrap() throws Exception {
    String largeCode = "999999999999999999999999999999";
    for (String code :
        List.of("3002", "A10", "1001", "608", "A2", largeCode, "601", "2908", "A02", "3001")) {
      apartment(code, "55");
    }
    List<String> expected =
        List.of("601", "608", "1001", "2908", "3001", "3002", largeCode, "A02", "A2", "A10");
    for (String endpoint : List.of("/apartments", "/bootstrap")) {
      JsonNode response = call("GET", endpoint, null, token, 200);
      JsonNode apartments = endpoint.equals("/bootstrap") ? response.path("apartments") : response;
      List<String> codes = new ArrayList<>();
      apartments.forEach(a -> codes.add(a.path("code").asText()));
      assertEquals(expected, codes);
    }
    apartment("602", "45");
    List<String> updated = new ArrayList<>();
    call("GET", "/bootstrap", null, token, 200)
        .path("apartments")
        .forEach(a -> updated.add(a.path("code").asText()));
    assertEquals(
        List.of("601", "602", "608", "1001", "2908", "3001", "3002", largeCode, "A02", "A2", "A10"),
        updated);
  }

  @Test
  void residentsFollowApartmentNumericOrderWithHouseholderFirst() throws Exception {
    long top = apartment("3001", "150");
    long middle = apartment("1001", "55");
    long first = apartment("603", "45");
    long topHead =
        call("POST", "/residents", residentBody(top, "Chủ hộ tầng 30", true), token, 201)
            .path("id")
            .asLong();
    long firstMember =
        call("POST", "/residents", residentBody(first, "Thành viên đến trước", false), token, 201)
            .path("id")
            .asLong();
    long middleHead =
        call("POST", "/residents", residentBody(middle, "Chủ hộ tầng 10", true), token, 201)
            .path("id")
            .asLong();
    long firstHead =
        call("POST", "/residents", residentBody(first, "Chủ hộ tầng 6", true), token, 201)
            .path("id")
            .asLong();
    long secondMember =
        call("POST", "/residents", residentBody(first, "Thành viên đến sau", false), token, 201)
            .path("id")
            .asLong();
    List<Long> expected = List.of(firstHead, firstMember, secondMember, middleHead, topHead);
    for (String endpoint : List.of("/residents", "/bootstrap")) {
      JsonNode response = call("GET", endpoint, null, token, 200);
      JsonNode residents = endpoint.equals("/bootstrap") ? response.path("residents") : response;
      List<Long> ids = new ArrayList<>();
      residents.forEach(r -> ids.add(r.path("id").asLong()));
      assertEquals(expected, ids);
    }
    call(
        "PUT",
        "/residents/" + firstMember,
        residentBody(middle, "Thành viên đến trước", false),
        token,
        200);
    List<Long> updated = new ArrayList<>();
    call("GET", "/bootstrap", null, token, 200)
        .path("residents")
        .forEach(r -> updated.add(r.path("id").asLong()));
    assertEquals(List.of(firstHead, secondMember, middleHead, firstMember, topHead), updated);
  }

  @Test
  void usernamesRoundTripUnicodePunctuationAnd108CodePoints() throws Exception {
    for (String username :
        List.of(
            "O'Neil/\\#<>&Đỗ😀",
            "name+tag@example.com",
            "a".repeat(108),
            "😀".repeat(108),
            "İ".repeat(108),
            "😃😃😃",
            "ab\u200Bcd")) {
      JsonNode registered = call("POST", "/auth/register", registration(username), null, 201);
      long id = registered.path("user").path("id").asLong();
      assertEquals(username, registered.path("user").path("username").asText());
      assertEquals(
          username,
          jdbc.queryForObject("select username from bm_users where id=?", String.class, id));
      assertEquals(
          id,
          call(
                  "POST",
                  "/auth/login",
                  Map.of("username", username, "password", "BlueMoon@123"),
                  null,
                  200)
              .path("user")
              .path("id")
              .asLong());
      call("POST", "/auth/register", registration(username), null, 409);
    }
    call(
        "POST",
        "/auth/login",
        Map.of("username", "TESTADMIN", "password", "BlueMoon@123"),
        null,
        200);
    call("POST", "/auth/register", registration("TESTADMIN"), null, 409);
    assertThrows(
        org.springframework.dao.DataIntegrityViolationException.class,
        () ->
            jdbc.update(
                "insert into bm_users (username,password_hash,full_name,email,role) select"
                    + " username,password_hash,full_name,email,role from bm_users where username=?",
                "testadmin"));
  }

  @Test
  void usernameFormatRejectsLengthAndWhitespaceWithoutCreatingUsers() throws Exception {
    List<String> invalid =
        new ArrayList<>(List.of("", "ab", "😀😀", "a".repeat(109), "😀".repeat(109)));
    int[] whitespace = {
      9, 10, 11, 12, 13, 32, 133, 160, 5760, 8192, 8193, 8194, 8195, 8196, 8197, 8198, 8199, 8200,
      8201, 8202, 8232, 8233, 8239, 8287, 12288, 65279
    };
    for (int codePoint : whitespace) {
      String space = Character.toString(codePoint);
      invalid.add(space + "valid");
      invalid.add("va" + space + "lid");
      invalid.add("valid" + space);
    }
    for (String username : invalid) {
      JsonNode failure = call("POST", "/auth/register", registration(username), null, 400);
      assertTrue(failure.toString().contains("108"), failure.toString());
      call(
          "POST",
          "/auth/login",
          Map.of("username", username, "password", "BlueMoon@123"),
          null,
          400);
    }
    Map<String, Object> missing = new HashMap<>(registration("valid"));
    missing.remove("username");
    call("POST", "/auth/register", missing, null, 400);
    missing.put("username", null);
    call("POST", "/auth/register", missing, null, 400);
    assertEquals(1, jdbc.queryForObject("select count(*) from bm_users", Integer.class));
  }

  private Map<String, Object> registration(String username) {
    return Map.of(
        "username",
        username,
        "password",
        "BlueMoon@123",
        "fullName",
        "Người kiểm thử",
        "email",
        "username-test@example.com",
        "registrationCode",
        "TEST-REGISTRATION");
  }

  @Test
  void vehicleOwnerAndBrandSupportLegacyRequestsAndIndependentDetails() throws Exception {
    long apartment = apartment("A0101", "55");
    Map<String, Object> body =
        new HashMap<>(
            Map.of("apartmentId", apartment, "type", "MOTORBIKE", "plate", "29-M1-900.01"));
    JsonNode created = call("POST", "/vehicles", body, token, 201);
    long id = created.path("id").asLong();
    assertEquals("", created.path("ownerName").asText());
    assertEquals("", created.path("brand").asText());
    body.put("ownerName", "  Trần Ngọc Ánh  ");
    body.put("brand", "  Honda  ");
    JsonNode updated = call("PUT", "/vehicles/" + id, body, token, 200);
    assertEquals("Trần Ngọc Ánh", updated.path("ownerName").asText());
    assertEquals("Honda", updated.path("brand").asText());
    assertNotEquals(
        updated.path("ownerName").asText(),
        jdbc.queryForObject(
            "select owner_name from apartments where id=?", String.class, apartment));
    body.remove("ownerName");
    body.put("brand", null);
    updated = call("PUT", "/vehicles/" + id, body, token, 200);
    assertEquals("Trần Ngọc Ánh", updated.path("ownerName").asText());
    assertEquals("Honda", updated.path("brand").asText());
    body.put("ownerName", "a".repeat(121));
    call("PUT", "/vehicles/" + id, body, token, 400);
    body.put("ownerName", "Trần Ngọc Ánh");
    body.put("brand", "b".repeat(81));
    call("POST", "/vehicles", body, token, 400);
    assertEquals(1, jdbc.queryForObject("select count(*) from vehicles", Integer.class));
    assertEquals(
        "Honda", jdbc.queryForObject("select brand from vehicles where id=?", String.class, id));
    body.put("ownerName", "");
    body.put("brand", "");
    updated = call("PUT", "/vehicles/" + id, body, token, 200);
    assertEquals("", updated.path("ownerName").asText());
    assertEquals("", updated.path("brand").asText());
  }

  @Test
  void pricingManualBillsAndSnapshots() throws Exception {
    long apartment = apartment("A0101", "100.5");
    call(
        "POST",
        "/vehicles",
        Map.of("apartmentId", apartment, "type", "MOTORBIKE", "plate", "59-A1-12345"),
        token,
        201);
    long car =
        call(
                "POST",
                "/vehicles",
                Map.of("apartmentId", apartment, "type", "CAR", "plate", "51K-67890"),
                token,
                201)
            .path("id")
            .asLong();
    long service = fee("Dịch vụ", "SERVICE", "AREA", "5000");
    long management = fee("Quản lý", "MANAGEMENT", "AREA", "7000");
    long parking = fee("Gửi xe", "PARKING", "VEHICLE", "0");
    long electricity = legacyManualFee("Điện", "ELECTRICITY");
    money("502500", invoice(service, apartment).path("amount"));
    money("703500", invoice(management, apartment).path("amount"));
    money("1270000", invoice(parking, apartment).path("amount"));
    long manual = invoice(electricity, apartment).path("id").asLong();
    money("0", invoice(electricity, apartment).path("amount"));
    call("PUT", "/invoices/" + manual, Map.of("amount", 456789), token, 200);
    money("456789", invoice(electricity, apartment).path("amount"));
    call("PUT", "/apartments/" + apartment, apartmentUpdateBody(), token, 200);
    long parkingInvoice = invoice(parking, apartment).path("id").asLong();
    payment(parkingInvoice, 70000, 201);
    call("DELETE", "/vehicles/" + car, null, token, 204);
    assertEquals(
        0, jdbc.queryForObject("select count(*) from vehicles where id=?", Integer.class, car));
    money("70000", invoice(parking, apartment).path("paidAmount"));
    assertEquals(
        1,
        jdbc.queryForObject(
            "select count(*) from payments where invoice_id=? and amount=70000",
            Integer.class,
            parkingInvoice));
    JsonNode registered = call("GET", "/vehicles", null, token, 200);
    assertEquals(1, registered.size());
    assertFalse(registered.get(0).has("active"));
    call("DELETE", "/vehicles/" + car, null, token, 404);
    call(
        "PUT",
        "/vehicles/" + car,
        Map.of("apartmentId", apartment, "type", "CAR", "plate", "51K-67890"),
        token,
        404);
    call(
        "POST",
        "/vehicles",
        Map.of("apartmentId", apartment, "type", "CAR", "plate", "51K-67890"),
        token,
        201);
    call(
        "POST",
        "/vehicles",
        Map.of("apartmentId", apartment, "type", "CAR", "plate", "51K-67890"),
        token,
        409);
    money("502500", invoice(service, apartment).path("amount"));
    money("1270000", invoice(parking, apartment).path("amount"));
    call(
        "PUT",
        "/invoices/" + invoice(service, apartment).path("id").asLong(),
        Map.of("amount", 1),
        token,
        400);
  }

  @Test
  void partialPaymentsOverpaymentAndSeparateContributions() throws Exception {
    long apartment = apartment("A0101", "50");
    long management = fee("Quản lý", "MANAGEMENT", "AREA", "7000");
    long invoiceId = invoice(management, apartment).path("id").asLong();
    payment(invoiceId, 100000, 201);
    assertEquals("PARTIAL", invoice(management, apartment).path("status").asText());
    payment(invoiceId, 250001, 400);
    payment(invoiceId, 250000, 201);
    assertEquals("PAID", invoice(management, apartment).path("status").asText());
    payment(invoiceId, 1, 400);
    call("DELETE", "/fees/" + management, null, token, 409);
    call(
        "PUT", "/fees/" + management, feeBody("Quản lý", "MANAGEMENT", "AREA", "8000"), token, 409);
    call("POST", "/fees", feeBody("Quỹ chung", "CONTRIBUTION", "FIXED", "10000"), token, 400);
    call(
        "POST",
        "/payments",
        Map.of(
            "invoiceId",
            invoiceId,
            "amount",
            0.5,
            "method",
            "CASH",
            "payerName",
            "Nguyễn Văn An",
            "note",
            ""),
        token,
        400);
    JsonNode payments = call("GET", "/payments", null, token, 200);
    assertEquals(2, payments.size());
    assertTrue(payments.get(0).path("receiptNumber").asText().startsWith("BM-"));
  }

  @Test
  void concurrentCollectorsCannotOverpay() throws Exception {
    long apartment = apartment("A0101", "50");
    long electricity = legacyManualFee("Điện", "ELECTRICITY");
    long invoiceId = invoice(electricity, apartment).path("id").asLong();
    call("PUT", "/invoices/" + invoiceId, Map.of("amount", 100000), token, 200);
    var pool = Executors.newFixedThreadPool(2);
    try {
      Callable<Integer> collect =
          () ->
              raw("POST", "/payments", paymentBody(invoiceId, 60000), token)
                  .getResponse()
                  .getStatus();
      List<Integer> statuses = new ArrayList<>();
      for (var future : pool.invokeAll(List.of(collect, collect))) statuses.add(future.get());
      statuses.sort(Integer::compareTo);
      assertEquals(List.of(201, 400), statuses);
    } finally {
      pool.shutdownNow();
    }
    money("60000", invoice(electricity, apartment).path("paidAmount"));
    assertEquals(1, call("GET", "/payments", null, token, 200).size());
    call("PUT", "/invoices/" + invoiceId, Map.of("amount", 200000), token, 409);
  }

  @Test
  void monthlyHouseholdBillCombinesLinesAndLeavesInternetSeparate() throws Exception {
    long apartment = apartment("601", "50");
    long other = apartment("602", "50");
    long service = fee("Dịch vụ", "SERVICE", "AREA", "5000");
    long management = fee("Quản lý", "MANAGEMENT", "AREA", "7000");
    long water = legacyManualFee("Nước", "WATER");
    long internet = legacyManualFee("Internet chu kỳ năm", "INTERNET");
    call("PUT", "/invoices/" + invoice(water, apartment).path("id").asLong(), Map.of("amount", 50000), token, 200);
    long internetInvoice = invoice(internet, apartment).path("id").asLong();
    call("PUT", "/invoices/" + internetInvoice, Map.of("amount", 1200000), token, 200);
    JsonNode bills = call("GET", "/household-invoices?period=2026-11", null, token, 200);
    assertEquals(2, bills.size());
    JsonNode bill = bills.get(0);
    assertEquals(apartment, bill.path("apartmentId").asLong());
    assertEquals("HD-202611-" + apartment, bill.path("billNumber").asText());
    money("650000", bill.path("amount"));
    assertEquals(3, bill.path("items").size());
    for (JsonNode item : bill.path("items")) {
      assertNotEquals("INTERNET", item.path("type").asText());
      assertTrue(item.has("billingDetails"));
    }
    assertEquals(0, call("GET", "/household-invoices?period=2026-10", null, token, 200).size());
    call("GET", "/household-invoices?period=2026-99", null, token, 400);
    JsonNode partial = call("POST", "/household-invoices/collect", Map.of("apartmentId", apartment, "period", "2026-11", "amount", 300000), token, 201);
    assertEquals("PARTIAL", partial.path("bill").path("status").asText());
    money("350000", partial.path("bill").path("remaining"));
    assertEquals(2, partial.path("payments").size());
    String collectionId = partial.path("collectionId").asText();
    assertEquals(36, collectionId.length());
    String paidAt = partial.path("payments").get(0).path("paidAt").asText();
    String receiptDate = java.time.Instant.parse(paidAt).atZone(java.time.ZoneId.of("Asia/Ho_Chi_Minh")).format(java.time.format.DateTimeFormatter.ofPattern("yyyyMMdd"));
    for (JsonNode payment : partial.path("payments")) {
      assertEquals(collectionId, payment.path("collectionId").asText());
      assertEquals(paidAt, payment.path("paidAt").asText());
      assertTrue(payment.path("receiptNumber").asText().startsWith("BM-" + receiptDate + "-"));
      assertEquals("CASH", payment.path("method").asText());
      assertFalse(payment.path("payerName").asText().isBlank());
    }
    money("250000", invoice(service, apartment).path("paidAmount"));
    money("50000", invoice(management, apartment).path("paidAmount"));
    money("0", invoice(internet, apartment).path("paidAmount"));
    money("0", invoice(service, other).path("paidAmount"));
    JsonNode full = call("POST", "/household-invoices/collect", Map.of("apartmentId", apartment, "period", "2026-11", "amount", 350000, "method", "BANK_TRANSFER", "payerName", "Người thanh toán", "note", "Tất toán tháng"), token, 201);
    assertEquals("PAID", full.path("bill").path("status").asText());
    money("0", full.path("bill").path("remaining"));
    assertNotEquals(collectionId, full.path("collectionId").asText());
    call("POST", "/household-invoices/collect", Map.of("apartmentId", apartment, "period", "2026-11", "amount", 1), token, 400);
    payment(internetInvoice, 1200000, 201);
    money("1200000", invoice(internet, apartment).path("paidAmount"));
    JsonNode allBills = call("GET", "/household-invoices", null, token, 200);
    assertEquals(2, allBills.size());
    money("650000", allBills.get(0).path("amount"));
  }

  @Test
  void concurrentHouseholdCollectionsSerializeAcrossAllChargeLines() throws Exception {
    long apartment = apartment("601", "50");
    long service = fee("Dịch vụ", "SERVICE", "AREA", "5000");
    long management = fee("Quản lý", "MANAGEMENT", "AREA", "7000");
    var pool = Executors.newFixedThreadPool(2);
    try {
      Callable<Integer> collect = () -> raw("POST", "/household-invoices/collect", Map.of("apartmentId", apartment, "period", "2026-11", "amount", 360000), token).getResponse().getStatus();
      List<Integer> statuses = new ArrayList<>();
      for (var result : pool.invokeAll(List.of(collect, collect))) statuses.add(result.get());
      statuses.sort(Integer::compareTo);
      assertEquals(List.of(201, 400), statuses);
    } finally {
      pool.shutdownNow();
    }
    money("250000", invoice(service, apartment).path("paidAmount"));
    money("110000", invoice(management, apartment).path("paidAmount"));
    assertEquals(1, jdbc.queryForObject("select count(distinct collection_id) from payments", Integer.class));
    assertEquals(new BigDecimal("360000"), jdbc.queryForObject("select sum(amount) from payments", BigDecimal.class));
  }

  @Test
  void householdCollectionRollsBackEarlierPaymentsWhenLaterLineFails() throws Exception {
    long apartment = apartment("601", "50");
    long service = fee("Dịch vụ", "SERVICE", "AREA", "5000");
    long management = fee("Quản lý", "MANAGEMENT", "AREA", "7000");
    AtomicInteger calls = new AtomicInteger();
    org.mockito.Mockito.doAnswer(invocation -> {
      if (calls.incrementAndGet() == 2) throw ApiException.bad("Simulated second-line failure");
      return invocation.callRealMethod();
    }).when(business).collect(org.mockito.ArgumentMatchers.anyLong(), org.mockito.ArgumentMatchers.any(ApiTypes.PaymentBody.class), org.mockito.ArgumentMatchers.anyString(), org.mockito.ArgumentMatchers.any(java.time.Instant.class));
    try {
      call("POST", "/household-invoices/collect", Map.of("apartmentId", apartment, "period", "2026-11", "amount", 600000), token, 400);
      assertEquals(2, calls.get());
      assertEquals(0, jdbc.queryForObject("select count(*) from payments", Integer.class));
      money("0", invoice(service, apartment).path("paidAmount"));
      money("0", invoice(management, apartment).path("paidAmount"));
    } finally {
      org.mockito.Mockito.reset(business);
    }
  }

  @Test
  void donationsHaveTheirOwnCampaignLedgerAndNeverCreateInvoiceDebt() throws Exception {
    long apartment = apartment("601", "50");
    long campaign = call("POST", "/donation-campaigns", Map.of("name", "Tết sẻ chia", "description", "Hỗ trợ các hộ khó khăn"), token, 201).path("id").asLong();
    JsonNode donated = call("POST", "/donations", Map.of("campaignId", campaign, "apartmentId", apartment, "amount", 250000, "note", "Đóng góp tự nguyện"), token, 201);
    money("250000", donated.path("amount"));
    assertEquals("CASH", donated.path("method").asText());
    assertTrue(donated.path("receiptNumber").asText().startsWith("QG-"));
    assertFalse(donated.path("collectorName").asText().isBlank());
    String payerSnapshot = donated.path("payerName").asText();
    call("PUT", "/apartments/" + apartment, Map.of("ownerName", "Chủ mới", "phone", "", "status", "OCCUPIED"), token, 200);
    assertEquals(payerSnapshot, call("GET", "/donations?campaignId=" + campaign, null, token, 200).get(0).path("payerName").asText());
    call("POST", "/donations", Map.of("campaignId", campaign, "apartmentId", apartment, "amount", 1000000, "method", "BANK_TRANSFER", "payerName", "Hộ gia đình 601"), token, 201);
    assertEquals(0, jdbc.queryForObject("select count(*) from fees", Integer.class));
    assertEquals(0, jdbc.queryForObject("select count(*) from invoices", Integer.class));
    assertEquals(0, jdbc.queryForObject("select count(*) from payments", Integer.class));
    JsonNode bootstrap = call("GET", "/bootstrap", null, token, 200);
    assertEquals(1, bootstrap.path("campaigns").size());
    assertEquals(2, bootstrap.path("donations").size());
    call("PUT", "/donation-campaigns/" + campaign, Map.of("name", "Tết sẻ chia", "active", false), token, 200);
    call("POST", "/donations", Map.of("campaignId", campaign, "apartmentId", apartment, "amount", 10000), token, 409);
    assertEquals(2, call("GET", "/donations", null, token, 200).size());
    call("DELETE", "/donations/" + donated.path("id").asLong(), null, token, 404);
    call("PUT", "/donations/" + donated.path("id").asLong(), Map.of("amount", 1), token, 404);
  }

  @Test
  void collectionAndDonationValidateMoneyAndForeignKeysBeforeWriting() throws Exception {
    long apartment = apartment("601", "50");
    long campaign = call("POST", "/donation-campaigns", Map.of("name", "Từ thiện"), token, 201).path("id").asLong();
    for (Object invalid : List.of(0, -1, 0.5, new BigDecimal("1000000000000"))) {
      call("POST", "/donations", Map.of("campaignId", campaign, "apartmentId", apartment, "amount", invalid), token, 400);
      call("POST", "/household-invoices/collect", Map.of("apartmentId", apartment, "period", "2026-11", "amount", invalid), token, 400);
    }
    call("POST", "/donations", Map.of("campaignId", campaign, "apartmentId", Long.MAX_VALUE, "amount", 100), token, 404);
    call("POST", "/donations", Map.of("campaignId", Long.MAX_VALUE, "apartmentId", apartment, "amount", 100), token, 404);
    call("POST", "/household-invoices/collect", Map.of("apartmentId", apartment, "period", "2026-11", "amount", 100), token, 404);
    assertEquals(0, jdbc.queryForObject("select count(*) from donations", Integer.class));
  }

  @Test
  void duplicateFeesValidationAndResidencyHistory() throws Exception {
    long apartment = apartment("A0101", "70");
    call("POST", "/fees", feeBody("Sai giá", "SERVICE", "AREA", "2499"), token, 400);
    fee("Dịch vụ", "SERVICE", "AREA", "5000");
    call("POST", "/fees", feeBody("Tên khác", "SERVICE", "AREA", "6000"), token, 409);
    call("POST", "/fees", feeBody("Sai cách tính", "WATER", "FIXED", "10000"), token, 400);
    long resident =
        call(
                "POST",
                "/residents",
                Map.of(
                    "apartmentId",
                    apartment,
                    "fullName",
                    "Nguyễn An",
                    "dateOfBirth",
                    "1990-01-01",
                    "gender",
                    "MALE",
                    "identityNumber",
                    "079123456789",
                    "phone",
                    "0901234567",
                    "relationship",
                    "Chủ hộ",
                    "status",
                    "PERMANENT"),
                token,
                201)
            .path("id")
            .asLong();
    call(
        "POST",
        "/residency-events",
        Map.of(
            "residentId",
            resident,
            "type",
            "MOVE_OUT",
            "startDate",
            "2026-11-01",
            "reason",
            "Chuyển nơi ở"),
        token,
        405);
    call("DELETE", "/residents/" + resident, null, token, 204);
    call("DELETE", "/residents/" + resident, null, token, 204);
    assertEquals(0, call("GET", "/residents", null, token, 200).size());
    assertEquals(2, call("GET", "/residency-events", null, token, 200).size());
    call("DELETE", "/apartments/" + apartment, null, token, 405);
  }

  @Test
  void unicodeAndNullableUniqueIdentityNumbers() throws Exception {
    long apartment = apartment("A0101", "70");
    Map<String, Object> body =
        new HashMap<>(
            Map.of(
                "apartmentId",
                apartment,
                "fullName",
                "Đỗ Thị Hương",
                "dateOfBirth",
                "1990-01-01",
                "gender",
                "FEMALE",
                "phone",
                "",
                "relationship",
                "Chủ hộ",
                "status",
                "PERMANENT"));
    body.put("identityNumber", null);
    long first = call("POST", "/residents", body, token, 201).path("id").asLong();
    body.put("fullName", "Nguyễn Trần Bảo Châu");
    body.put("identityNumber", "   ");
    body.put("relationship", "Thành viên");
    long second = call("POST", "/residents", body, token, 201).path("id").asLong();
    body.put("identityNumber", "079123456789");
    call("POST", "/residents", body, token, 201);
    call("POST", "/residents", body, token, 409);
    call("PUT", "/residents/" + second, body, token, 409);
    Map<String, Object> ownerUpdate = new HashMap<>(apartmentUpdateBody());
    ownerUpdate.put("ownerName", "Chủ nhà ở nơi khác");
    ownerUpdate.put("phone", "0987654321");
    call("PUT", "/apartments/" + apartment, ownerUpdate, token, 200);
    assertEquals(
        "Chủ nhà ở nơi khác",
        jdbc.queryForObject(
            "select owner_name from apartments where id=?", String.class, apartment));
    assertEquals(
        "Đỗ Thị Hương",
        jdbc.queryForObject("select full_name from residents where id=?", String.class, first));
    assertEquals(
        "Nguyễn Trần Bảo Châu",
        jdbc.queryForObject("select full_name from residents where id=?", String.class, second));
    assertNull(
        jdbc.queryForObject(
            "select identity_number from residents where id=?", String.class, second));
    assertEquals(
        2,
        jdbc.queryForObject(
            "select count(*) from residents where identity_number is null", Integer.class));
    assertEquals(3, call("GET", "/residents", null, token, 200).size());
  }

  @Test
  void apartmentClassHometownAndHouseholderRoundTrip() throws Exception {
    long apartmentId = apartment("1001", "240");
    jdbc.update("update apartments set apartment_type='PRESIDENTIAL' where id=?", apartmentId);
    JsonNode apartment =
        call("PUT", "/apartments/" + apartmentId, apartmentUpdateBody(), token, 200);
    assertEquals("PRESIDENTIAL", apartment.path("apartmentType").asText());
    Map<String, Object> resident =
        new HashMap<>(
            Map.of(
                "apartmentId",
                apartment.path("id").asLong(),
                "fullName",
                "Nguyễn Minh An",
                "dateOfBirth",
                "1988-03-12",
                "gender",
                "MALE",
                "identityNumber",
                "999088000001",
                "phone",
                "0999000001",
                "relationship",
                "Chủ hộ",
                "status",
                "PERMANENT",
                "hometown",
                "Hà Nội",
                "isHouseholder",
                true));
    JsonNode first = call("POST", "/residents", resident, token, 201);
    assertTrue(first.path("isHouseholder").asBoolean());
    assertEquals("Hà Nội", first.path("hometown").asText());
    resident.put("identityNumber", "999188000002");
    resident.put("fullName", "Trần Ngọc Anh");
    call("POST", "/residents", resident, token, 409);
    call("DELETE", "/residents/" + first.path("id").asLong(), null, token, 204);
    call("POST", "/residents", resident, token, 201);
    assertFalse(
        jdbc.queryForObject(
            "select is_householder from residents where id=?",
            Boolean.class,
            first.path("id").asLong()));
    assertEquals(
        "Hà Nội",
        jdbc.queryForObject(
            "select hometown from residents where id=?", String.class, first.path("id").asLong()));
    assertEquals(
        "PRESIDENTIAL",
        call("PUT", "/apartments/" + apartmentId, apartmentUpdateBody(), token, 200)
            .path("apartmentType")
            .asText());
  }

  @Test
  void residentLifecyclePreservesSnapshotsAndSupportsReturningResidents() throws Exception {
    long first = apartment("601", "55"), second = apartment("1001", "45");
    Map<String, Object> body = new HashMap<>(residentBody(first, "Tên ban đầu", false));
    body.put("identityNumber", "999000000001");
    long id = call("POST", "/residents", body, token, 201).path("id").asLong();
    JsonNode events = call("GET", "/residency-events", null, token, 200);
    assertEquals(1, events.size());
    assertEquals("MOVE_IN", events.get(0).path("type").asText());
    assertEquals("Tên ban đầu", events.get(0).path("residentName").asText());
    assertEquals("601", events.get(0).path("apartmentCode").asText());
    assertEquals(
        java.time.LocalDate.now(java.time.ZoneId.of("Asia/Ho_Chi_Minh")).toString(),
        events.get(0).path("occurredOn").asText());
    assertFalse(events.get(0).has("endDate"));
    body.put("fullName", "Tên sau chỉnh sửa");
    body.put("status", "TEMPORARY");
    call("PUT", "/residents/" + id, body, token, 200);
    assertEquals(events, call("GET", "/residency-events", null, token, 200));
    body.put("apartmentId", second);
    call("PUT", "/residents/" + id, body, token, 200);
    events = call("GET", "/residency-events", null, token, 200);
    assertEquals(3, events.size());
    assertEquals("1001", events.get(0).path("apartmentCode").asText());
    assertEquals("MOVE_IN", events.get(0).path("type").asText());
    assertEquals("601", events.get(1).path("apartmentCode").asText());
    assertEquals("MOVE_OUT", events.get(1).path("type").asText());
    call("DELETE", "/residents/" + id, null, token, 204);
    call("PUT", "/residents/" + id, body, token, 404);
    assertEquals(0, call("GET", "/bootstrap", null, token, 200).path("residents").size());
    assertEquals(4, call("GET", "/residency-events", null, token, 200).size());
    assertEquals(
        false, jdbc.queryForObject("select active from residents where id=?", Boolean.class, id));
    assertEquals(id, call("POST", "/residents", body, token, 201).path("id").asLong());
    assertEquals(1, call("GET", "/residents", null, token, 200).size());
    assertEquals(5, call("GET", "/residency-events", null, token, 200).size());
    body.put("status", "MOVED_OUT");
    call("POST", "/residents", body, token, 400);
    assertEquals(5, call("GET", "/residency-events", null, token, 200).size());
  }

  @Test
  void concurrentResidentDeletesRecordOneDeparture() throws Exception {
    long apartment = apartment("601", "55");
    long id =
        call("POST", "/residents", residentBody(apartment, "Cư dân", true), token, 201)
            .path("id")
            .asLong();
    var pool = Executors.newFixedThreadPool(2);
    try {
      Callable<Integer> remove =
          () -> raw("DELETE", "/residents/" + id, null, token).getResponse().getStatus();
      for (var future : pool.invokeAll(List.of(remove, remove))) assertEquals(204, future.get());
    } finally {
      pool.shutdownNow();
    }
    assertEquals(2, call("GET", "/residency-events", null, token, 200).size());
    assertFalse(
        jdbc.queryForObject("select is_householder from residents where id=?", Boolean.class, id));
  }

  @Test
  void structuredHometownsAcceptVietnamForeignAndLegacyAddresses() throws Exception {
    long apartment = apartment("601", "55");
    Map<String, Object> body = new HashMap<>(residentBody(apartment, "Người nước ngoài", false));
    body.put("hometownCountryCode", "JP");
    body.put("hometownProvince", "東京都");
    body.put("hometownWard", "新宿区");
    body.put("hometownDetail", "西新宿 2丁目");
    JsonNode resident = call("POST", "/residents", body, token, 201);
    long id = resident.path("id").asLong();
    assertEquals("JP", resident.path("hometownCountryCode").asText());
    assertTrue(resident.path("hometown").asText().contains("西新宿"));
    body.put("hometownCountryCode", "VN");
    body.put("hometownProvince", "Thành phố Hà Nội");
    body.put("hometownWard", "Phường Hà Đông");
    body.put("hometownDetail", "Tổ dân phố 1");
    resident = call("PUT", "/residents/" + id, body, token, 200);
    assertEquals(
        "Tổ dân phố 1, Phường Hà Đông, Thành phố Hà Nội, Việt Nam",
        resident.path("hometown").asText());
    body.put("hometownCountryCode", "ZZ");
    call("PUT", "/residents/" + id, body, token, 400);
    assertEquals(1, call("GET", "/residency-events", null, token, 200).size());
    Map<String, Object> legacy = new HashMap<>(residentBody(apartment, "Quê quán cũ", false));
    legacy.put("hometown", "Thôn cũ, xã cũ, huyện cũ, tỉnh cũ");
    JsonNode old = call("POST", "/residents", legacy, token, 201);
    assertEquals(legacy.get("hometown"), old.path("hometown").asText());
  }

  @Test
  void moveReasonsAreValidatedStoredAndNeverOverwrittenByRepeatedDeletes() throws Exception {
    long first = apartment("601", "55"), second = apartment("602", "45");
    Map<String, Object> body = new HashMap<>(residentBody(first, "Cư dân có ghi chú", false));
    body.put("reason", "a".repeat(501));
    call("POST", "/residents", body, token, 400);
    assertEquals(0, call("GET", "/residency-events", null, token, 200).size());
    body.put("reason", "  Gia đình chuyển đến sinh sống.\n ");
    long id = call("POST", "/residents", body, token, 201).path("id").asLong();
    assertEquals(
        "Gia đình chuyển đến sinh sống.",
        call("GET", "/residency-events", null, token, 200).get(0).path("reason").asText());
    body.put("status", "TEMPORARY");
    body.put("reason", "Sửa hồ sơ không sửa lịch sử cũ.");
    call("PUT", "/residents/" + id, body, token, 200);
    JsonNode events = call("GET", "/residency-events", null, token, 200);
    assertEquals(1, events.size());
    assertEquals("Gia đình chuyển đến sinh sống.", events.get(0).path("reason").asText());
    body.put("apartmentId", second);
    body.put("reason", "  Chuyển sang căn hộ mới.  ");
    call("PUT", "/residents/" + id, body, token, 200);
    events = call("GET", "/residency-events", null, token, 200);
    assertEquals(3, events.size());
    assertEquals("Chuyển sang căn hộ mới.", events.get(0).path("reason").asText());
    assertEquals("Chuyển sang căn hộ mới.", events.get(1).path("reason").asText());
    call("DELETE", "/residents/" + id, Map.of("reason", "a".repeat(501)), token, 400);
    assertEquals(1, call("GET", "/residents", null, token, 200).size());
    String departure = "Đ".repeat(500);
    call("DELETE", "/residents/" + id, Map.of("reason", departure), token, 204);
    call("DELETE", "/residents/" + id, Map.of("reason", "Không ghi trùng"), token, 204);
    events = call("GET", "/residency-events", null, token, 200);
    assertEquals(4, events.size());
    assertEquals(departure, events.get(0).path("reason").asText());
  }

  @Test
  void bulkMeterDraftPreviewAndPublicationKeepVacantUnitsAndZeroUsage() throws Exception {
    long a = apartment("601", "55"), b = apartment("602", "45");
    jdbc.update("update apartments set status='VACANT' where id=?", b);
    long tariff = billingTariff("ELECTRICITY", "2027-01-01", true);
    long ma = meter(a, "ELECTRICITY", "100", "2027-01-01"),
        mb = meter(b, "ELECTRICITY", "200", "2027-01-01");
    JsonNode draft = billingBatch("ELECTRICITY", "2027-01", tariff);
    long batch = draft.path("batch").path("id").asLong();
    assertEquals(2, draft.path("missingCount").asInt());
    assertEquals(0, jdbc.queryForObject("select count(*) from invoices", Integer.class));
    JsonNode partial = saveReadings(batch, List.of(Map.of("meterId", ma, "currentValue", 170)));
    assertEquals(1, partial.path("missingCount").asInt());
    assertFalse(partial.path("canPublish").asBoolean());
    call(
        "POST",
        "/billing/utility-batches/" + batch + "/publish",
        Map.of("previewToken", partial.path("previewToken").asText(), "acknowledgeWarnings", true),
        token,
        400);
    saveReadings(batch, List.of(Map.of("meterId", mb, "currentValue", 200)));
    JsonNode preview =
        call("POST", "/billing/utility-batches/" + batch + "/preview", Map.of(), token, 200);
    assertTrue(preview.path("canPublish").asBoolean());
    money("103500", preview.path("total"));
    assertEquals(0, jdbc.queryForObject("select count(*) from invoices", Integer.class));
    JsonNode published = publishBatch(batch, preview);
    long fee = published.path("batch").path("feeId").asLong();
    assertEquals("PUBLISHED", published.path("batch").path("status").asText());
    money("103500", invoice(fee, a).path("amount"));
    money("0", invoice(fee, b).path("amount"));
    assertFalse(invoice(fee, a).path("billingDetails").asText().isBlank());
    call(
        "PUT", "/invoices/" + invoice(fee, a).path("id").asLong(), Map.of("amount", 1), token, 400);
    call("DELETE", "/fees/" + fee, null, token, 409);
    call(
        "PUT",
        "/billing/utility-batches/" + batch + "/readings",
        Map.of("readings", List.of(Map.of("meterId", ma, "currentValue", 180))),
        token,
        409);
    publishBatch(batch, preview);
    assertEquals(1, jdbc.queryForObject("select count(*) from fees", Integer.class));
    assertEquals(2, jdbc.queryForObject("select count(*) from invoices", Integer.class));
    payment(invoice(fee, a).path("id").asLong(), 103500, 201);
    assertEquals("PAID", invoice(fee, a).path("status").asText());
  }

  @Test
  void bulkReadingsAreAtomicAndPreviewCannotPublishAfterChanges() throws Exception {
    long a = apartment("601", "55"), b = apartment("602", "45");
    long tariff = billingTariff("WATER", "2027-01-01", false);
    long ma = meter(a, "WATER", "100", "2027-01-01"), mb = meter(b, "WATER", "200", "2027-01-01");
    long batch = billingBatch("WATER", "2027-01", tariff).path("batch").path("id").asLong();
    call(
        "PUT",
        "/billing/utility-batches/" + batch + "/readings",
        Map.of(
            "readings",
            List.of(
                Map.of("meterId", ma, "currentValue", 110),
                Map.of("meterId", mb, "currentValue", 199))),
        token,
        400);
    assertEquals(
        0,
        jdbc.queryForObject(
            "select count(*) from utility_readings where current_value is not null",
            Integer.class));
    saveReadings(
        batch,
        List.of(
            Map.of("meterId", ma, "currentValue", 110),
            Map.of("meterId", mb, "currentValue", 220)));
    JsonNode preview =
        call("POST", "/billing/utility-batches/" + batch + "/preview", Map.of(), token, 200);
    saveReadings(batch, List.of(Map.of("meterId", ma, "currentValue", 111)));
    call(
        "POST",
        "/billing/utility-batches/" + batch + "/publish",
        Map.of("previewToken", preview.path("previewToken").asText(), "acknowledgeWarnings", true),
        token,
        409);
    assertEquals(0, jdbc.queryForObject("select count(*) from invoices", Integer.class));
    preview = call("POST", "/billing/utility-batches/" + batch + "/preview", Map.of(), token, 200);
    publishBatch(batch, preview);
  }

  @Test
  void publishedClosingBecomesNextOpeningAndAnomaliesNeedAcknowledgement() throws Exception {
    long a = apartment("601", "55"), tariff = billingTariff("WATER", "2027-01-01", false);
    long meter = meter(a, "WATER", "100", "2027-01-01");
    long jan = billingBatch("WATER", "2027-01", tariff).path("batch").path("id").asLong();
    JsonNode ready = saveReadings(jan, List.of(Map.of("meterId", meter, "currentValue", 110)));
    publishBatch(jan, ready);
    JsonNode feb = billingBatch("WATER", "2027-02", tariff);
    long batch = feb.path("batch").path("id").asLong();
    money("110", feb.path("readings").get(0).path("previousValue"));
    JsonNode high = saveReadings(batch, List.of(Map.of("meterId", meter, "currentValue", 160)));
    assertTrue(high.path("warnings").size() > 0);
    call(
        "POST",
        "/billing/utility-batches/" + batch + "/publish",
        Map.of("previewToken", high.path("previewToken").asText(), "acknowledgeWarnings", false),
        token,
        400);
    publishBatch(batch, high);
    long oldFee =
        call("GET", "/billing/utility-batches/" + jan, null, token, 200)
            .path("batch")
            .path("feeId")
            .asLong();
    money("20000", invoice(oldFee, a).path("amount"));
  }

  @Test
  void utilitiesRejectDirectCreationAndTariffOrMeterValidation() throws Exception {
    long a = apartment("601", "55");
    for (String type : List.of("ELECTRICITY", "WATER", "INTERNET"))
      call("POST", "/fees", feeBody("Không nhập tay", type, "MANUAL", "0"), token, 400);
    call(
        "POST",
        "/billing/tariffs",
        Map.of(
            "type",
            "WATER",
            "name",
            "Sai bậc",
            "effectiveFrom",
            "2027-01-01",
            "tiers",
            List.of(Map.of("upperLimit", 50, "unitPrice", 1000)),
            "vatPercent",
            0,
            "otherFeePercent",
            0),
        token,
        400);
    meter(a, "ELECTRICITY", "0", "2027-01-01");
    call(
        "POST",
        "/billing/meters",
        Map.of(
            "apartmentId",
            a,
            "type",
            "ELECTRICITY",
            "serial",
            "DUPLICATE-METER",
            "initialReading",
            0,
            "installedOn",
            "2027-01-01"),
        token,
        409);
    long future = billingTariff("WATER", "2027-02-01", false);
    call(
        "POST",
        "/billing/utility-batches",
        Map.of("type", "WATER", "period", "2027-01", "tariffId", future, "dueDate", "2027-01-28"),
        token,
        400);
  }

  @Test
  void internetChargesWholeThirtyDayCyclesAndFreezesRegistrationTerms() throws Exception {
    long a = apartment("601", "55"), b = apartment("602", "45");
    apartment("603", "45");
    long p1 = internetPlan("Cơ bản", "FPT", 1, 200000);
    long p2 = internetPlan("Gia đình", "VNPT", 3, 180000);
    subscription(a, p1, "2027-01-01");
    long subB = subscription(b, p2, "2027-01-16");
    JsonNode preview = internetPreview("2027-01");
    assertEquals(2, preview.path("rows").size());
    money("940000", preview.path("total")); // Jan 1 + Jan 31 monthly, one full 90-day term.
    money("940000", preview.path("pendingTotal"));
    assertEquals(2, preview.path("rows").get(0).path("cycles").asInt());
    assertEquals(0, jdbc.queryForObject("select count(*) from invoices", Integer.class));
    call(
        "PUT",
        "/billing/internet-plans/" + p2,
        Map.of(
            "name",
            "Gói mới",
            "provider",
            "Viettel",
            "termMonths",
            12,
            "monthlyPrice",
            100000,
            "description",
            "",
            "active",
            false),
        token,
        200);
    money("940000", internetPreview("2027-01").path("total"));
    JsonNode setup = call("GET", "/billing/setup", null, token, 200);
    JsonNode frozen = null;
    for (JsonNode sub : setup.path("internetSubscriptions"))
      if (sub.path("id").asLong() == subB) frozen = sub;
    assertNotNull(frozen);
    assertEquals("VNPT", frozen.path("provider").asText());
    assertEquals(3, frozen.path("termMonths").asInt());
    money("180000", frozen.path("monthlyPrice"));
    JsonNode issued = publishInternet("2027-01", preview, 200);
    long fee = issued.path("feeId").asLong();
    money("540000", invoice(fee, b).path("amount"));
    String snapshot = invoice(fee, b).path("billingDetails").asText();
    JsonNode details = json.readTree(snapshot);
    assertEquals("PREPAID_CYCLE", details.path("billingMode").asText());
    assertEquals("VNPT", details.path("segments").get(0).path("provider").asText());
    assertEquals("2027-04-16", details.path("segments").get(0).path("endDate").asText());
    assertEquals(90, details.path("days").asInt());
    money("940000", issued.path("issuedTotal"));
    money("0", issued.path("pendingTotal"));
    publishInternet("2027-01", preview, 200); // Retry is idempotent.
    assertEquals(2, jdbc.queryForObject("select count(*) from invoices", Integer.class));
    assertEquals(snapshot, invoice(fee, b).path("billingDetails").asText());
    assertEquals(0, internetPreview("2027-02").path("rows").size());
    money("200000", internetPreview("2027-03").path("total"));
    call("DELETE", "/fees/" + fee, null, token, 409);
  }

  @Test
  void internetExactWholePackagePriceNeverUsesADividedMonthlyAverage() throws Exception {
    long a = apartment("601", "55"), b = apartment("602", "45");
    JsonNode plan = call("POST", "/billing/internet-plans",
        Map.of("name", "Gói ba tháng", "provider", "FPT", "termMonths", 3,
            "cyclePrice", 1000000, "active", true), token, 201);
    long planId = plan.path("id").asLong();
    money("1000000", plan.path("cyclePrice"));
    assertTrue(plan.path("monthlyPrice").isNull());
    long registered = subscription(a, planId, "2027-01-01");
    JsonNode january = internetPreview("2027-01");
    money("1000000", january.path("total"));
    call("PUT", "/billing/internet-plans/" + planId,
        Map.of("name", "Gói ba tháng mới", "provider", "FPT", "termMonths", 3,
            "cyclePrice", 1100000, "active", true), token, 200);
    subscription(b, planId, "2027-02-01");
    JsonNode issued = publishInternet("2027-01", january, 200);
    JsonNode firstInvoice = invoice(issued.path("feeId").asLong(), a);
    money("1000000", firstInvoice.path("amount"));
    payment(firstInvoice.path("id").asLong(), 1000000, 201);
    money("1000000", invoice(issued.path("feeId").asLong(), a).path("paidAmount"));
    assertEquals("PAID", invoice(issued.path("feeId").asLong(), a).path("status").asText());
    String frozenSnapshot = firstInvoice.path("billingDetails").asText();
    JsonNode segment = json.readTree(frozenSnapshot).path("segments").get(0);
    money("1000000", segment.path("cyclePrice"));
    money("1000000", segment.path("amount"));
    assertTrue(segment.path("monthlyPrice").isNull());
    assertEquals("2027-04-01", segment.path("endDate").asText());
    money("1100000", internetPreview("2027-02").path("total"));
    money("0", internetPreview("2027-03").path("total"));
    JsonNode april = publishInternet("2027-04", internetPreview("2027-04"), 200);
    money("1000000", invoice(april.path("feeId").asLong(), a).path("amount"));
    assertEquals(frozenSnapshot, invoice(issued.path("feeId").asLong(), a).path("billingDetails").asText());
    assertEquals(new BigDecimal("1000000"), jdbc.queryForObject(
        "select cycle_price from internet_subscriptions where id=?", BigDecimal.class, registered));
    assertNull(jdbc.queryForObject(
        "select monthly_price from internet_subscriptions where id=?", BigDecimal.class, registered));
  }

  @Test
  void internetCyclePriceValidatesWholeMoneyAndRetainsLegacyMonthlyFallback() throws Exception {
    long a = apartment("601", "55");
    for (Object invalid : List.of(0, -1, new BigDecimal("0.5"), new BigDecimal("1000000000000")))
      call("POST", "/billing/internet-plans", Map.of("name", "Sai giá", "provider", "VNPT",
          "termMonths", 3, "cyclePrice", invalid), token, 400);
    call("POST", "/billing/internet-plans", Map.of("name", "Thiếu giá", "provider", "VNPT",
        "termMonths", 3), token, 400);
    long legacy = internetPlan("Gói cũ", "Viettel", 3, 333333);
    // Before migration old records have only a monthly price. Keep their exact old obligation.
    jdbc.update("update internet_plans set cycle_price=null where id=?", legacy);
    long registered = subscription(a, legacy, "2027-01-01");
    jdbc.update("update internet_subscriptions set cycle_price=null where id=?", registered);
    JsonNode january = publishInternet("2027-01", internetPreview("2027-01"), 200);
    money("999999", january.path("total"));
    JsonNode segment = json.readTree(invoice(january.path("feeId").asLong(), a)
        .path("billingDetails").asText()).path("segments").get(0);
    money("999999", segment.path("cyclePrice"));
    money("333333", segment.path("monthlyPrice"));
    // Already issued prepaid snapshots predate cyclePrice. Their cycle identity and
    // original amount remain authoritative and must not be issued again on preview/retry.
    JsonNode oldSnapshot = json.readTree(invoice(january.path("feeId").asLong(), a)
        .path("billingDetails").asText());
    ((com.fasterxml.jackson.databind.node.ObjectNode) oldSnapshot.path("segments").get(0))
        .remove("cyclePrice");
    String oldDetails = json.writeValueAsString(oldSnapshot);
    jdbc.update("update invoices set billing_details=? where fee_id=?", oldDetails,
        january.path("feeId").asLong());
    JsonNode retry = internetPreview("2027-01");
    money("0", retry.path("pendingTotal"));
    money("999999", retry.path("issuedTotal"));
    publishInternet("2027-01", retry, 200);
    assertEquals(oldDetails, invoice(january.path("feeId").asLong(), a).path("billingDetails").asText());
    assertEquals(1, jdbc.queryForObject("select count(*) from invoices", Integer.class));
    var oldConstructor = new BillingTypes.PlanBody("Gói cũ", "Viettel", 3,
        new BigDecimal("333333"), "", true);
    assertNull(oldConstructor.cyclePrice());
    assertEquals(new BigDecimal("333333"), oldConstructor.monthlyPrice());
  }

  @Test
  void internetAnnualCycleRenewsAfterExactlyThreeHundredSixtyDays() throws Exception {
    long a = apartment("601", "55");
    long plan = internetPlan("Gói năm", "Viettel", 12, 150000);
    long sub = subscription(a, plan, "2027-01-01");
    JsonNode january = publishInternet("2027-01", internetPreview("2027-01"), 200);
    money("1800000", january.path("total"));
    JsonNode details =
        json.readTree(invoice(january.path("feeId").asLong(), a).path("billingDetails").asText());
    assertEquals("2027-12-27", details.path("segments").get(0).path("endDate").asText());
    assertEquals(360, january.path("rows").get(0).path("days").asInt());
    for (int month = 2; month <= 11; month++) {
      JsonNode none = internetPreview("2027-" + String.format("%02d", month));
      assertEquals(0, none.path("rows").size());
      money("0", none.path("total"));
    }
    JsonNode december = internetPreview("2027-12");
    money("1800000", december.path("total"));
    JsonNode renewal = publishInternet("2027-12", december, 200);
    JsonNode second =
        json.readTree(invoice(renewal.path("feeId").asLong(), a).path("billingDetails").asText());
    assertEquals("2027-12-27", second.path("segments").get(0).path("startDate").asText());
    assertEquals("2028-12-21", second.path("segments").get(0).path("endDate").asText());
    assertEquals(0, internetPreview("2028-01").path("rows").size());
    // A retroactive end cannot cancel an already issued renewal.
    call(
        "PUT",
        "/billing/internet-subscriptions/" + sub,
        Map.of("endDate", "2027-12-27"),
        token,
        409);
    call(
        "PUT",
        "/billing/internet-subscriptions/" + sub,
        Map.of("endDate", "2027-12-28"),
        token,
        200);
    money("1800000", internetPreview("2027-12").path("total"));
    assertEquals(0, internetPreview("2028-12").path("rows").size());
  }

  @Test
  void internetMidTermSwitchKeepsOldDebtAndPublishesSupplementWithoutDuplication()
      throws Exception {
    long a = apartment("601", "55");
    long annual = internetPlan("Gói năm", "FPT", 12, 150000);
    long monthly = internetPlan("Gói tháng", "VNPT", 1, 240000);
    long old = subscription(a, annual, "2027-01-01");
    JsonNode first = publishInternet("2027-01", internetPreview("2027-01"), 200);
    long fee = first.path("feeId").asLong();
    String snapshot = invoice(fee, a).path("billingDetails").asText();
    // End service in the middle of the prepaid cycle. The full annual debt survives.
    call(
        "PUT",
        "/billing/internet-subscriptions/" + old,
        Map.of("endDate", "2027-01-16"),
        token,
        200);
    subscription(a, monthly, "2027-01-16");
    JsonNode pending = internetPreview("2027-01");
    assertFalse(pending.path("published").asBoolean());
    money("2040000", pending.path("total"));
    money("1800000", pending.path("issuedTotal"));
    money("240000", pending.path("pendingTotal"));
    money("1800000", invoice(fee, a).path("amount"));
    publishInternet("2027-01", first, 409); // Old preview cannot authorize new liability.
    JsonNode result = publishInternet("2027-01", pending, 200);
    assertTrue(result.path("published").asBoolean());
    money("2040000", result.path("issuedTotal"));
    money("0", result.path("pendingTotal"));
    assertNotEquals(fee, result.path("feeId").asLong());
    money("240000", invoice(result.path("feeId").asLong(), a).path("amount"));
    assertEquals(snapshot, invoice(fee, a).path("billingDetails").asText());
    publishInternet("2027-01", pending, 200);
    assertEquals(2, jdbc.queryForObject("select count(*) from invoices", Integer.class));
    assertEquals(2, jdbc.queryForObject("select count(*) from fees", Integer.class));
    assertEquals(0, jdbc.queryForObject("select count(*) from payments", Integer.class));
  }

  @Test
  void internetUnissuedEndedContractStillOwesFullTermAndEndIsExclusive() throws Exception {
    long a = apartment("601", "55");
    long plan = internetPlan("Sáu tháng", "VNPT", 6, 170000);
    long sub = subscription(a, plan, "2027-01-10");
    call(
        "PUT",
        "/billing/internet-subscriptions/" + sub,
        Map.of("endDate", "2027-01-11"),
        token,
        200);
    JsonNode january = internetPreview("2027-01");
    money("1020000", january.path("total"));
    assertEquals(180, january.path("rows").get(0).path("days").asInt());
    assertEquals(0, internetPreview("2027-02").path("rows").size());
    // An end exactly at the next cycle start prevents that renewal.
    call(
        "PUT",
        "/billing/internet-subscriptions/" + sub,
        Map.of("endDate", "2027-07-09"),
        token,
        200);
    assertEquals(0, internetPreview("2027-07").path("rows").size());
  }

  @Test
  void internetSubscriptionDateRangesDoNotOverlapAndZeroRecipientsCannotPublish() throws Exception {
    long a = apartment("601", "55"), plan = internetPlan("Cơ bản", 310000);
    long sub = subscription(a, plan, "2027-01-01");
    call(
        "POST",
        "/billing/internet-subscriptions",
        Map.of("apartmentId", a, "planId", plan, "startDate", "2027-01-16"),
        token,
        409);
    call(
        "PUT",
        "/billing/internet-subscriptions/" + sub,
        Map.of("endDate", "2027-01-16"),
        token,
        200);
    subscription(a, plan, "2027-01-16");
    money("620000", internetPreview("2027-01").path("total"));
    call(
        "PUT",
        "/billing/internet-subscriptions/" + sub,
        Map.of("endDate", "2027-01-20"),
        token,
        409);
    publishInternet("2026-12", internetPreview("2026-12"), 400);
    call(
        "POST",
        "/billing/internet-plans",
        Map.of(
            "name",
            "Invalid",
            "provider",
            "FPT",
            "termMonths",
            2,
            "monthlyPrice",
            100000,
            "active",
            true),
        token,
        400);
    call(
        "POST",
        "/billing/internet-plans",
        Map.of(
            "name",
            "Invalid",
            "provider",
            "FPT",
            "termMonths",
            12,
            "monthlyPrice",
            999999999999L,
            "active",
            true),
        token,
        400);
    call(
        "POST",
        "/billing/internet-subscriptions",
        Map.of("apartmentId", a, "planId", plan, "startDate", "1999-01-01"),
        token,
        400);
  }

  @Test
  void simultaneousInternetPublishAndSupplementEachIssueCyclesOnlyOnce() throws Exception {
    long a = apartment("601", "55"), plan = internetPlan("Gói ba tháng", "FPT", 3, 180000);
    long old = subscription(a, plan, "2027-01-01");
    JsonNode firstPreview = internetPreview("2027-01");
    var pool = Executors.newFixedThreadPool(2);
    try {
      var attempts =
          pool.invokeAll(
              List.<Callable<JsonNode>>of(
                  () -> publishInternet("2027-01", firstPreview, 200),
                  () -> publishInternet("2027-01", firstPreview, 200)));
      long fee = attempts.get(0).get().path("feeId").asLong();
      assertEquals(fee, attempts.get(1).get().path("feeId").asLong());
      assertEquals(1, jdbc.queryForObject("select count(*) from invoices", Integer.class));
      call(
          "PUT",
          "/billing/internet-subscriptions/" + old,
          Map.of("endDate", "2027-01-16"),
          token,
          200);
      subscription(a, plan, "2027-01-16");
      JsonNode supplement = internetPreview("2027-01");
      var supplements =
          pool.invokeAll(
              List.<Callable<JsonNode>>of(
                  () -> publishInternet("2027-01", supplement, 200),
                  () -> publishInternet("2027-01", supplement, 200)));
      assertEquals(
          supplements.get(0).get().path("feeId").asLong(),
          supplements.get(1).get().path("feeId").asLong());
      assertEquals(2, jdbc.queryForObject("select count(*) from invoices", Integer.class));
      money("1080000", internetPreview("2027-01").path("total"));
    } finally {
      pool.shutdownNow();
    }
  }

  @Test
  void oldProratedInternetSnapshotRemainsReadableWithoutRetroactiveRepricing() throws Exception {
    long a = apartment("601", "55"), plan = internetPlan("Cũ", 310000);
    long sub = subscription(a, plan, "2027-01-01");
    JsonNode current = publishInternet("2027-01", internetPreview("2027-01"), 200);
    long fee = current.path("feeId").asLong();
    String historical =
        json.writeValueAsString(
            Map.of(
                "kind",
                "SUBSCRIPTION",
                "planNames",
                "Tên gói cũ",
                "days",
                31,
                "segments",
                List.of(
                    Map.of(
                        "subscriptionId",
                        sub,
                        "planId",
                        plan,
                        "planName",
                        "Tên gói cũ",
                        "monthlyPrice",
                        310000,
                        "startDate",
                        "2027-01-01",
                        "endDate",
                        "2027-02-01",
                        "days",
                        31,
                        "amount",
                        310000))));
    jdbc.update(
        "update invoices set amount = ?, billing_details = ? where fee_id = ?",
        310000,
        historical,
        fee);
    JsonNode old = internetPreview("2027-01");
    money("310000", old.path("total"));
    money("0", old.path("pendingTotal"));
    assertTrue(old.path("published").asBoolean());
    assertEquals("Tên gói cũ", old.path("rows").get(0).path("planNames").asText());
    assertEquals(historical, invoice(fee, a).path("billingDetails").asText());
    call(
        "PUT",
        "/billing/internet-subscriptions/" + sub,
        Map.of("endDate", "2027-01-16"),
        token,
        409);
  }

  @Test
  void replacementMetersUseOneApartmentTierCalculationAndKeepClosingHistory() throws Exception {
    long a = apartment("601", "55"), tariff = billingTariff("ELECTRICITY", "2027-01-01", true);
    long old = meter(a, "ELECTRICITY", "100", "2027-01-01");
    call("PUT", "/billing/meters/" + old, Map.of("retiredOn", "2027-01-16"), token, 200);
    long replacement = meter(a, "ELECTRICITY", "0", "2027-01-16");
    long batch = billingBatch("ELECTRICITY", "2027-01", tariff).path("batch").path("id").asLong();
    JsonNode view =
        saveReadings(
            batch,
            List.of(
                Map.of("meterId", old, "currentValue", 140),
                Map.of("meterId", replacement, "currentValue", 30)));
    money("103500", view.path("total"));
    long fee = publishBatch(batch, view).path("batch").path("feeId").asLong();
    assertEquals(
        1, jdbc.queryForObject("select count(*) from invoices where fee_id=?", Integer.class, fee));
    assertEquals(
        2, json.readTree(invoice(fee, a).path("billingDetails").asText()).path("readings").size());
    JsonNode next = billingBatch("ELECTRICITY", "2027-02", tariff);
    assertEquals(1, next.path("readings").size());
    assertEquals(replacement, next.path("readings").get(0).path("meterId").asLong());
    money("30", next.path("readings").get(0).path("previousValue"));
    call("PUT", "/billing/meters/" + old, Map.of("retiredOn", "2027-01-15"), token, 409);
  }

  @Test
  void missingPreviousMonthBlocksPublicationAndDraftRefreshesAfterPreviousMonthCloses()
      throws Exception {
    long a = apartment("601", "55"), tariff = billingTariff("WATER", "2027-01-01", false);
    long meter = meter(a, "WATER", "100", "2027-01-01");
    long feb = billingBatch("WATER", "2027-02", tariff).path("batch").path("id").asLong();
    JsonNode blocked = saveReadings(feb, List.of(Map.of("meterId", meter, "currentValue", 120)));
    assertFalse(blocked.path("canPublish").asBoolean());
    assertFalse(blocked.path("warnings").isEmpty());
    call(
        "POST",
        "/billing/utility-batches/" + feb + "/publish",
        Map.of("previewToken", blocked.path("previewToken").asText(), "acknowledgeWarnings", true),
        token,
        409);
    long jan = billingBatch("WATER", "2027-01", tariff).path("batch").path("id").asLong();
    publishBatch(jan, saveReadings(jan, List.of(Map.of("meterId", meter, "currentValue", 110))));
    JsonNode refreshed =
        call("POST", "/billing/utility-batches/" + feb + "/preview", Map.of(), token, 200);
    money("110", refreshed.path("readings").get(0).path("previousValue"));
    money("20000", refreshed.path("total"));
    assertTrue(refreshed.path("canPublish").asBoolean());
    publishBatch(feb, refreshed);
  }

  @Test
  void draftBillingSettingsCanBeCorrectedAndInvalidateThePreviousPreview() throws Exception {
    long a = apartment("601", "55"), tariff = billingTariff("WATER", "2027-01-01", false);
    long meter = meter(a, "WATER", "100", "2027-01-01");
    long batch = billingBatch("WATER", "2027-01", tariff).path("batch").path("id").asLong();
    JsonNode old = saveReadings(batch, List.of(Map.of("meterId", meter, "currentValue", 110)));
    long replacementTariff = billingTariff("WATER", "2027-01-01", true);
    JsonNode changed =
        call(
            "PUT",
            "/billing/utility-batches/" + batch,
            Map.of("tariffId", replacementTariff, "dueDate", "2027-02-05"),
            token,
            200);
    money("110", changed.path("readings").get(0).path("currentValue"));
    money("11500", changed.path("total"));
    call(
        "POST",
        "/billing/utility-batches/" + batch + "/publish",
        Map.of("previewToken", old.path("previewToken").asText(), "acknowledgeWarnings", true),
        token,
        409);
    publishBatch(batch, changed);
    call(
        "PUT",
        "/billing/utility-batches/" + batch,
        Map.of("tariffId", tariff, "dueDate", "2027-02-06"),
        token,
        409);
  }

  @Test
  void utilityBatchListsUseBoundedQueriesAndKeepPublishedAndDraftCalculations() throws Exception {
    Map<String, Long> tariffs = new LinkedHashMap<>();
    Map<String, List<Long>> meters = new LinkedHashMap<>();
    for (String type : List.of("ELECTRICITY", "WATER")) {
      tariffs.put(type, billingTariff(type, "2027-01-01", type.equals("ELECTRICITY")));
      meters.put(type, new ArrayList<>());
    }
    int apartmentCount = 16;
    for (int index = 0; index < apartmentCount; index++) {
      long apartment = apartment(String.valueOf(601 + index), "50");
      for (String type : tariffs.keySet())
        meters.get(type).add(meter(apartment, type, "100", "2027-01-01"));
    }
    for (String type : tariffs.keySet()) {
      for (String period : List.of("2027-01", "2027-02")) {
        long batch = billingBatch(type, period, tariffs.get(type)).path("batch").path("id").asLong();
        int next = period.equals("2027-01") ? 150 : 190;
        List<Map<String, Object>> readings = meters.get(type).stream()
            .map(id -> Map.<String, Object>of("meterId", id, "currentValue", next)).toList();
        publishBatch(batch, saveReadings(batch, readings));
      }
      billingBatch(type, "2027-03", tariffs.get(type));
    }
    var statistics = entityManagers.unwrap(org.hibernate.SessionFactory.class).getStatistics();
    boolean enabled = statistics.isStatisticsEnabled();
    statistics.setStatisticsEnabled(true);
    try {
      statistics.clear();
      JsonNode published = call("GET", "/billing/utility-batches?period=2027-02", null, token, 200);
      long publishedQueries = statistics.getPrepareStatementCount();
      assertEquals(2, published.size());
      assertTrue(publishedQueries <= 20, "Published utility list executed " + publishedQueries + " statements");
      for (JsonNode batch : published) {
        boolean electricity = batch.path("batch").path("type").asText().equals("ELECTRICITY");
        money(electricity ? "736000" : "1280000", batch.path("total"));
        assertEquals(apartmentCount, batch.path("readings").size());
        assertEquals(0, batch.path("warnings").size());
        for (JsonNode reading : batch.path("readings")) {
          money("150", reading.path("previousValue"));
          money("190", reading.path("currentValue"));
          money("40", reading.path("usage"));
          money("50", reading.path("previousUsage"));
          money(electricity ? "46000" : "80000", reading.path("amount"));
          assertFalse(reading.path("serial").asText().isBlank());
          assertFalse(reading.path("apartmentCode").asText().isBlank());
        }
      }
      statistics.clear();
      JsonNode drafts = call("GET", "/billing/utility-batches?period=2027-03", null, token, 200);
      long draftQueries = statistics.getPrepareStatementCount();
      assertEquals(2, drafts.size());
      assertTrue(draftQueries <= 26, "Draft utility list executed " + draftQueries + " statements");
      for (JsonNode batch : drafts) {
        assertEquals(apartmentCount, batch.path("missingCount").asInt());
        assertEquals(0, batch.path("warnings").size());
        assertFalse(batch.path("canPublish").asBoolean());
        for (JsonNode reading : batch.path("readings")) {
          money("190", reading.path("previousValue"));
          money("40", reading.path("previousUsage"));
          assertTrue(reading.path("currentValue").isNull());
        }
      }
    } finally {
      statistics.setStatisticsEnabled(enabled);
    }
  }

  private long billingTariff(String type, String effective, boolean tiered) throws Exception {
    Map<String, Object> last = new HashMap<>();
    last.put("upperLimit", null);
    last.put("unitPrice", 2000);
    return call(
            "POST",
            "/billing/tariffs",
            Map.of(
                "type",
                type,
                "name",
                "Biểu giá kiểm thử",
                "effectiveFrom",
                effective,
                "tiers",
                tiered ? List.of(Map.of("upperLimit", 50, "unitPrice", 1000), last) : List.of(last),
                "vatPercent",
                tiered ? 10 : 0,
                "otherFeePercent",
                tiered ? 5 : 0),
            token,
            201)
        .path("id")
        .asLong();
  }

  private long meter(long apartment, String type, String initial, String installed)
      throws Exception {
    return call(
            "POST",
            "/billing/meters",
            Map.of(
                "apartmentId",
                apartment,
                "type",
                type,
                "serial",
                type + "-" + apartment + "-" + UUID.randomUUID().toString().substring(0, 5),
                "initialReading",
                new BigDecimal(initial),
                "installedOn",
                installed),
            token,
            201)
        .path("id")
        .asLong();
  }

  private JsonNode billingBatch(String type, String period, long tariff) throws Exception {
    return call(
        "POST",
        "/billing/utility-batches",
        Map.of("type", type, "period", period, "tariffId", tariff, "dueDate", period + "-28"),
        token,
        201);
  }

  private JsonNode saveReadings(long batch, List<?> readings) throws Exception {
    return call(
        "PUT",
        "/billing/utility-batches/" + batch + "/readings",
        Map.of("readings", readings),
        token,
        200);
  }

  private JsonNode publishBatch(long batch, JsonNode preview) throws Exception {
    return call(
        "POST",
        "/billing/utility-batches/" + batch + "/publish",
        Map.of("previewToken", preview.path("previewToken").asText(), "acknowledgeWarnings", true),
        token,
        200);
  }

  private JsonNode internetPreview(String period) throws Exception {
    return call(
        "GET",
        "/billing/internet-preview?period=" + period + "&dueDate=" + period + "-28",
        null,
        token,
        200);
  }

  private JsonNode publishInternet(String period, JsonNode preview, int status) throws Exception {
    return call(
        "POST",
        "/billing/internet-publish",
        Map.of(
            "period",
            period,
            "dueDate",
            period + "-28",
            "previewToken",
            preview.path("previewToken").asText()),
        token,
        status);
  }

  private long internetPlan(String name, long price) throws Exception {
    return internetPlan(name, "FPT", 1, price);
  }

  private long internetPlan(String name, String provider, int term, long price) throws Exception {
    return call(
            "POST",
            "/billing/internet-plans",
            Map.of(
                "name",
                name,
                "provider",
                provider,
                "termMonths",
                term,
                "monthlyPrice",
                price,
                "description",
                "",
                "active",
                true),
            token,
            201)
        .path("id")
        .asLong();
  }

  private long subscription(long apartment, long plan, String date) throws Exception {
    return call(
            "POST",
            "/billing/internet-subscriptions",
            Map.of("apartmentId", apartment, "planId", plan, "startDate", date),
            token,
            201)
        .path("id")
        .asLong();
  }

  private long apartment(String code, String area) {
    return new SimpleJdbcInsert(jdbc)
        .withTableName("apartments")
        .usingColumns("code", "floor", "area", "owner_name", "phone", "status", "apartment_type")
        .usingGeneratedKeyColumns("id")
        .executeAndReturnKey(
            Map.of(
                "code",
                code,
                "floor",
                1,
                "area",
                new BigDecimal(area),
                "owner_name",
                "Nguyễn Văn An",
                "phone",
                "0901234567",
                "status",
                "OCCUPIED",
                "apartment_type",
                "STANDARD"))
        .longValue();
  }

  private Map<String, Object> residentBody(long apartmentId, String name, boolean householder) {
    return Map.of(
        "apartmentId",
        apartmentId,
        "fullName",
        name,
        "dateOfBirth",
        "1990-01-01",
        "gender",
        "MALE",
        "phone",
        "",
        "relationship",
        householder ? "Chủ hộ" : "Thành viên",
        "status",
        "PERMANENT",
        "isHouseholder",
        householder);
  }

  private Map<String, Object> apartmentUpdateBody() {
    return Map.of("ownerName", "Nguyễn Văn An", "phone", "0901234567", "status", "OCCUPIED");
  }

  // Simulate pre-migration invoices; new utility fees must use the bulk workflow.
  private long legacyManualFee(String name, String type) {
    Map<String, Object> values = new HashMap<>();
    values.put("name", name);
    values.put("type", type);
    values.put("calculation", "MANUAL");
    values.put("unit_price", 0);
    values.put("period", "2026-11");
    values.put("due_date", java.sql.Date.valueOf("2026-11-28"));
    values.put("mandatory", true);
    values.put("description", "");
    values.put("active", true);
    values.put("business_key", type + "|2026-11");
    long id =
        new SimpleJdbcInsert(jdbc)
            .withTableName("fees")
            .usingGeneratedKeyColumns("id")
            .usingColumns(values.keySet().toArray(String[]::new))
            .executeAndReturnKey(values)
            .longValue();
    jdbc.update(
        "insert into"
            + " invoices(fee_id,apartment_id,amount,paid_amount,status,version,billing_details)"
            + " select ?,id,0,0,'UNPAID',0,'' from apartments where status='OCCUPIED'",
        id);
    return id;
  }

  private long fee(String name, String type, String calculation, String price) throws Exception {
    return call("POST", "/fees", feeBody(name, type, calculation, price), token, 201)
        .path("id")
        .asLong();
  }

  private Map<String, Object> feeBody(String name, String type, String calculation, String price) {
    return Map.of(
        "name",
        name,
        "type",
        type,
        "calculation",
        calculation,
        "unitPrice",
        new BigDecimal(price),
        "period",
        "2026-11",
        "dueDate",
        "2026-11-28",
        "mandatory",
        true,
        "description",
        "");
  }

  private Map<String, Object> paymentBody(long id, long amount) {
    return Map.of(
        "invoiceId",
        id,
        "amount",
        amount,
        "method",
        "BANK_TRANSFER",
        "payerName",
        "Nguyễn Văn An",
        "note",
        "Đã đối soát");
  }

  private void payment(long id, long amount, int expected) throws Exception {
    call("POST", "/payments", paymentBody(id, amount), token, expected);
  }

  private JsonNode invoice(long fee, long apartment) throws Exception {
    for (JsonNode n : call("GET", "/invoices", null, token, 200))
      if (n.path("feeId").asLong() == fee && n.path("apartmentId").asLong() == apartment) return n;
    throw new AssertionError("Invoice not found");
  }

  private void money(String expected, JsonNode actual) {
    assertEquals(0, new BigDecimal(expected).compareTo(actual.decimalValue()));
  }

  private JsonNode call(String method, String path, Object body, String bearer, int expected)
      throws Exception {
    MvcResult result = raw(method, path, body, bearer);
    assertEquals(
        expected, result.getResponse().getStatus(), result.getResponse().getContentAsString());
    String response =
        result.getResponse().getContentAsString(java.nio.charset.StandardCharsets.UTF_8);
    return response.isBlank() ? json.nullNode() : json.readTree(response);
  }

  private MvcResult raw(String method, String path, Object body, String bearer) throws Exception {
    var builder = request(HttpMethod.valueOf(method), "/api" + path);
    if (bearer != null) builder.header("Authorization", "Bearer " + bearer);
    if (body != null)
      builder.contentType(MediaType.APPLICATION_JSON).content(json.writeValueAsBytes(body));
    return mvc.perform(builder).andReturn();
  }
}
