/* Thực hiện nghiệp vụ căn hộ, cư dân, phương tiện, khoản thu và thanh toán từng đầu mục; cung cấp dữ liệu khởi tạo giao diện. */
package vn.bluemoon;

import static vn.bluemoon.ApiTypes.*;
import static vn.bluemoon.Model.*;

import jakarta.persistence.EntityManager;
import jakarta.persistence.LockModeType;
import java.math.BigDecimal;
import java.math.BigInteger;
import java.math.RoundingMode;
import java.time.Instant;
import java.time.LocalDate;
import java.time.YearMonth;
import java.time.ZoneId;
import java.time.format.DateTimeFormatter;
import java.util.*;
import java.util.regex.Pattern;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
@Transactional
public class BusinessService {
  private static final BigDecimal MAX_MONEY = new BigDecimal("999999999999");
  private static final Pattern CODE_PARTS = Pattern.compile("[0-9]+|[^0-9]+");
  private final EntityManager em;
  private final AuthService auth;

  public BusinessService(EntityManager em, AuthService auth) {
    this.em = em;
    this.auth = auth;
  }

  @Transactional(readOnly = true)
  public Bootstrap bootstrap(long userId) {
    List<Apartment> apartments = apartments();
    return new Bootstrap(
        auth.user(userId),
        apartments,
        residents(apartments),
        residencyEvents(),
        vehicles(),
        fees(),
        invoices(),
        payments(),
        em.createQuery(
                "select c from DonationCampaign c order by c.createdAt desc,c.id desc",
                DonationsModel.DonationCampaign.class)
            .getResultList(),
        em.createQuery(
                "select d from Donation d order by d.paidAt desc,d.id desc",
                DonationsModel.Donation.class)
            .getResultList());
  }

  @Transactional(readOnly = true)
  public List<Apartment> apartments() {
    List<Apartment> apartments =
        em.createQuery("select a from Apartment a", Apartment.class).getResultList();
    apartments.sort(
        Comparator.comparing((Apartment a) -> a.code, BusinessService::compareApartmentCodes)
            .thenComparing(a -> a.id));
    return apartments;
  }

  private static int compareApartmentCodes(String first, String second) {
    var left = CODE_PARTS.matcher(first);
    var right = CODE_PARTS.matcher(second);
    while (left.find()) {
      if (!right.find()) return 1;
      String a = left.group(), b = right.group();
      int comparison =
          a.charAt(0) >= '0' && a.charAt(0) <= '9' && b.charAt(0) >= '0' && b.charAt(0) <= '9'
              ? new BigInteger(a).compareTo(new BigInteger(b))
              : a.compareToIgnoreCase(b);
      if (comparison != 0) return comparison;
    }
    if (right.find()) return -1;
    return first.compareTo(second);
  }

  @Transactional(readOnly = true)
  public List<Resident> residents() {
    return residents(apartments());
  }

  private List<Resident> residents(List<Apartment> apartments) {
    Map<Long, Integer> apartmentOrder = new HashMap<>();
    for (int index = 0; index < apartments.size(); index++)
      apartmentOrder.put(apartments.get(index).id, index);
    List<Resident> residents =
        em.createQuery("select r from Resident r where r.active = true", Resident.class)
            .getResultList();
    residents.sort(
        Comparator.comparingInt(
                (Resident r) -> apartmentOrder.getOrDefault(r.apartmentId, Integer.MAX_VALUE))
            .thenComparing(r -> !r.isHouseholder)
            .thenComparing(r -> r.id));
    return residents;
  }

  @Transactional(readOnly = true)
  public List<ResidencyEvent> residencyEvents() {
    return em.createQuery(
            "select e from ResidencyEvent e order by e.occurredOn desc,e.id desc",
            ResidencyEvent.class)
        .getResultList();
  }

  @Transactional(readOnly = true)
  public List<Vehicle> vehicles() {
    return em.createQuery("select v from Vehicle v order by v.id desc", Vehicle.class)
        .getResultList();
  }

  @Transactional(readOnly = true)
  public List<Fee> fees() {
    return em.createQuery("select f from Fee f order by f.period desc,f.id desc", Fee.class)
        .getResultList();
  }

  @Transactional(readOnly = true)
  public List<Invoice> invoices() {
    return em.createQuery("select i from Invoice i order by i.id desc", Invoice.class)
        .getResultList();
  }

  @Transactional(readOnly = true)
  public List<Payment> payments() {
    return em.createQuery("select p from Payment p order by p.paidAt desc,p.id desc", Payment.class)
        .getResultList();
  }

  public Apartment updateApartment(long id, ApartmentUpdateBody body) {
    Apartment a = required(Apartment.class, id, "Căn hộ");
    a.ownerName = clean(body.ownerName());
    a.phone = clean(body.phone());
    a.status = body.status();
    em.flush();
    return a;
  }

  public Resident saveResident(Long id, ResidentBody body) {
    String identity = normalizedCode(clean(body.identityNumber()));
    if (identity.isEmpty()) identity = null;
    Resident r = id == null ? new Resident() : required(Resident.class, id, "Cư dân");
    if (identity != null) {
      List<Resident> matches =
          em.createQuery(
                  "select r from Resident r where r.identityNumber = :identity", Resident.class)
              .setParameter("identity", identity)
              .getResultList();
      if (!matches.isEmpty() && !Objects.equals(matches.get(0).id, id)) {
        if (id != null || matches.get(0).active)
          throw ApiException.conflict("Số giấy tờ định danh đã tồn tại.");
        r = matches.get(0);
      }
    }
    Long previousApartment = r.apartmentId;
    Set<Long> apartmentsToLock = new TreeSet<>();
    apartmentsToLock.add(body.apartmentId());
    if (previousApartment != null) apartmentsToLock.add(previousApartment);
    for (Long apartmentId : apartmentsToLock) lockApartment(apartmentId);
    if (r.id != null) {
      em.refresh(r, LockModeType.PESSIMISTIC_WRITE);
      if (!Objects.equals(previousApartment, r.apartmentId))
        throw ApiException.conflict("Cư dân vừa được chuyển căn. Vui lòng tải lại dữ liệu.");
      if (id != null && !r.active) throw ApiException.missing("Cư dân đã chuyển đi.");
      if (id == null && r.active) throw ApiException.conflict("Cư dân đã được đăng ký lại.");
    }
    boolean householder =
        body.isHouseholder() != null
            ? body.isHouseholder()
            : body.relationship().trim().equalsIgnoreCase("Chủ hộ");
    if (householder
        && em.createQuery(
                    "select count(r) from Resident r where r.apartmentId = :apartment and"
                        + " r.isHouseholder = true and r.active = true and r.id <> :id",
                    Long.class)
                .setParameter("apartment", body.apartmentId())
                .setParameter("id", r.id == null ? -1L : r.id)
                .getSingleResult()
            > 0)
      throw ApiException.conflict(
          "Căn hộ đã có chủ hộ đang cư trú. Vui lòng cập nhật chủ hộ hiện tại trước.");
    boolean transferred = id != null && !Objects.equals(previousApartment, body.apartmentId());
    if (transferred) recordMove(r, EventType.MOVE_OUT, body.reason());
    r.isHouseholder = householder;
    updateHometown(r, body);
    r.apartmentId = body.apartmentId();
    r.fullName = body.fullName().trim();
    r.dateOfBirth = body.dateOfBirth();
    r.gender = body.gender();
    r.identityNumber = identity;
    r.phone = clean(body.phone());
    r.relationship = body.relationship().trim();
    r.status = body.status();
    r.active = true;
    if (r.id == null) em.persist(r);
    em.flush();
    if (id == null || transferred) recordMove(r, EventType.MOVE_IN, body.reason());
    em.flush();
    return r;
  }

  public void deleteResident(long id, String reason) {
    Resident r = required(Resident.class, id, "Cư dân");
    Long previousApartment = r.apartmentId;
    lockApartment(previousApartment);
    em.refresh(r, LockModeType.PESSIMISTIC_WRITE);
    if (!Objects.equals(previousApartment, r.apartmentId))
      throw ApiException.conflict("Cư dân vừa được chuyển căn. Vui lòng tải lại dữ liệu.");
    if (!r.active) return;
    recordMove(r, EventType.MOVE_OUT, reason);
    r.active = false;
    r.isHouseholder = false;
    em.flush();
  }

  private void lockApartment(long id) {
    if (em.find(Apartment.class, id, LockModeType.PESSIMISTIC_WRITE) == null)
      throw ApiException.missing("Không tìm thấy căn hộ.");
  }

  private void recordMove(Resident r, EventType type, String reason) {
    ResidencyEvent e = new ResidencyEvent();
    e.residentId = r.id;
    e.type = type;
    e.occurredOn = LocalDate.now(ZoneId.of("Asia/Ho_Chi_Minh"));
    e.residentName = r.fullName;
    e.apartmentId = r.apartmentId;
    e.apartmentCode =
        em.createQuery("select a.code from Apartment a where a.id = :id", String.class)
            .setParameter("id", r.apartmentId)
            .getSingleResult();
    e.reason = clean(reason);
    em.persist(e);
  }

  private void updateHometown(Resident r, ResidentBody body) {
    if (body.hometownCountryCode() == null) {
      if (body.hometown() != null && r.hometownCountryCode.isEmpty())
        r.hometown = clean(body.hometown());
      return;
    }
    String code = clean(body.hometownCountryCode());
    if (!code.isEmpty() && !Set.of(Locale.getISOCountries()).contains(code) && !code.equals("XK"))
      throw ApiException.bad("Quốc gia quê quán không hợp lệ.");
    String province = clean(body.hometownProvince()),
        ward = clean(body.hometownWard()),
        detail = clean(body.hometownDetail());
    if (!code.isEmpty() && province.isEmpty())
      throw ApiException.bad("Vui lòng nhập tỉnh/thành phố quê quán.");
    r.hometownCountryCode = code;
    r.hometownProvince = province;
    r.hometownWard = ward;
    r.hometownDetail = detail;
    if (code.isEmpty()) {
      r.hometown = clean(body.hometown());
    } else {
      String country =
          new Locale.Builder()
              .setRegion(code)
              .build()
              .getDisplayCountry(Locale.forLanguageTag("vi"));
      r.hometown =
          String.join(
              ", ",
              java.util.stream.Stream.of(detail, ward, province, country)
                  .filter(s -> !s.isEmpty())
                  .toList());
      if (r.hometown.length() > 500)
        throw ApiException.bad("Quê quán không được dài quá 500 ký tự.");
    }
  }

  public Vehicle saveVehicle(Long id, VehicleBody body) {
    required(Apartment.class, body.apartmentId(), "Căn hộ");
    String plate = normalizedCode(body.plate());
    if (count("select count(v) from Vehicle v where v.plate = :value and v.id <> :id", plate, id)
        > 0) throw ApiException.conflict("Biển số xe đã tồn tại.");
    Vehicle v = id == null ? new Vehicle() : required(Vehicle.class, id, "Phương tiện");
    v.apartmentId = body.apartmentId();
    v.type = body.type();
    v.plate = plate;
    v.ownerName = body.ownerName() == null ? v.ownerName : clean(body.ownerName());
    v.brand = body.brand() == null ? v.brand : clean(body.brand());
    if (id == null) em.persist(v);
    em.flush();
    return v;
  }

  public void deleteVehicle(long id) {
    em.remove(required(Vehicle.class, id, "Phương tiện"));
  }

  public Fee saveFee(Long id, FeeBody body) {
    if (body.type() == FeeType.CONTRIBUTION)
      throw ApiException.bad("Quyên góp được quản lý riêng theo mục quyên góp, không tạo hóa đơn.");
    if (id == null
        && (body.type() == FeeType.ELECTRICITY
            || body.type() == FeeType.WATER
            || body.type() == FeeType.INTERNET))
      throw ApiException.bad(
          "Điện/nước được lập qua kỳ chỉ số; internet được lập từ đăng ký gói cước tại Khoản thu.");
    validateFee(body);
    String key = body.type().name() + "|" + body.period();
    if (count("select count(f) from Fee f where f.businessKey = :value and f.id <> :id", key, id)
        > 0)
      throw ApiException.conflict(
          "Khoản thu này đã tồn tại trong kỳ. Vui lòng chỉnh sửa khoản thu hiện có.");
    Fee fee;
    List<Invoice> existing;
    if (id == null) {
      fee = new Fee();
      existing = List.of();
    } else {
      fee = em.find(Fee.class, id, LockModeType.PESSIMISTIC_WRITE);
      if (fee == null) throw ApiException.missing("Không tìm thấy khoản thu.");
      ensureEditableFee(fee);
      if ((body.type() == FeeType.ELECTRICITY
              || body.type() == FeeType.WATER
              || body.type() == FeeType.INTERNET)
          && (fee.type != body.type() || fee.calculation != Calculation.MANUAL))
        throw ApiException.bad(
            "Không thể chuyển khoản thu thông thường thành điện/nước/internet; hãy dùng quy trình"
                + " lập kỳ.");
      existing = lockedInvoices(id);
      ensureNoPayments(existing);
    }
    fee.name = body.name().trim();
    fee.type = body.type();
    fee.calculation = body.calculation();
    fee.unitPrice = body.unitPrice().setScale(0);
    fee.period = body.period();
    fee.dueDate = body.dueDate();
    fee.mandatory = true;
    fee.description = clean(body.description());
    fee.active = body.active() == null || body.active();
    fee.businessKey = key;
    if (id == null) em.persist(fee);
    em.flush();
    Map<Long, Invoice> byApartment = new HashMap<>();
    existing.forEach(i -> byApartment.put(i.apartmentId, i));
    List<Apartment> occupied =
        em.createQuery(
                "select a from Apartment a where a.status = :status order by a.id", Apartment.class)
            .setParameter("status", ApartmentStatus.OCCUPIED)
            .getResultList();
    for (Apartment a : occupied) {
      Invoice i = byApartment.remove(a.id);
      if (i == null) {
        i = new Invoice();
        i.feeId = fee.id;
        i.apartmentId = a.id;
        em.persist(i);
      }
      i.amount = calculate(fee, a);
      i.paidAmount = BigDecimal.ZERO;
      i.status = InvoiceStatus.UNPAID;
    }
    for (Invoice obsolete : byApartment.values()) em.remove(obsolete);
    em.flush();
    return fee;
  }

  public void deleteFee(long id) {
    Fee fee = em.find(Fee.class, id, LockModeType.PESSIMISTIC_WRITE);
    if (fee == null) throw ApiException.missing("Không tìm thấy khoản thu.");
    ensureEditableFee(fee);
    List<Invoice> existing = lockedInvoices(id);
    ensureNoPayments(existing);
    existing.forEach(em::remove);
    em.flush();
    em.remove(fee);
    em.flush();
  }

  public Invoice setInvoiceAmount(long id, InvoiceAmountBody body) {
    BigDecimal amount = money(body.amount(), false);
    Invoice invoice = lockedInvoice(id);
    Fee fee = required(Fee.class, invoice.feeId, "Khoản thu");
    if (fee.calculation != Calculation.MANUAL)
      throw ApiException.bad("Chỉ được nhập số tiền cho khoản thu tính thủ công.");
    if (invoice.paidAmount.signum() > 0)
      throw ApiException.conflict("Không thể sửa hóa đơn đã có thanh toán.");
    invoice.amount = amount;
    invoice.status = InvoiceStatus.UNPAID;
    em.flush();
    return invoice;
  }

  private void ensureEditableFee(Fee fee) {
    if (fee.calculation == Calculation.METERED || fee.calculation == Calculation.SUBSCRIPTION)
      throw ApiException.conflict(
          "Khoản thu đã phát hành từ kỳ chỉ số/gói internet, không thể sửa hoặc xóa trực tiếp.");
  }

  public Payment collect(long collectorId, PaymentBody body) {
    return collect(collectorId, body, "");
  }

  Payment collect(long collectorId, PaymentBody body, String collectionId) {
    return collect(collectorId, body, collectionId, Instant.now());
  }

  Payment collect(long collectorId, PaymentBody body, String collectionId, Instant paidAt) {
    BigDecimal amount = money(body.amount(), true);
    Invoice invoice = lockedInvoice(body.invoiceId());
    Fee fee = required(Fee.class, invoice.feeId, "Khoản thu");
    if (!fee.mandatory || fee.type == FeeType.CONTRIBUTION)
      throw ApiException.bad("Vui lòng ghi nhận khoản quyên góp tại mục quyên góp.");
    // Sau bước chặn quyên góp, mọi khoản thu ở đây đều là nghĩa vụ hóa đơn bắt buộc.
    BigDecimal total = invoice.paidAmount.add(amount);
    if (total.compareTo(invoice.amount) > 0)
      throw ApiException.bad("Số tiền thanh toán vượt quá số tiền còn phải thu.");
    if (total.compareTo(MAX_MONEY) > 0)
      throw ApiException.bad("Tổng thanh toán vượt giới hạn cho phép.");
    User collector = required(User.class, collectorId, "Người thu");
    Payment p = new Payment();
    p.invoiceId = invoice.id;
    p.amount = amount;
    p.method = body.method();
    p.payerName = body.payerName().trim();
    p.paidAt = paidAt;
    p.note = clean(body.note());
    p.collectorName = collector.fullName;
    p.collectionId = collectionId;
    p.receiptNumber =
        "BM-"
            + p.paidAt
                .atZone(ZoneId.of("Asia/Ho_Chi_Minh"))
                .format(DateTimeFormatter.ofPattern("yyyyMMdd"))
            + "-"
            + UUID.randomUUID()
                .toString()
                .replace("-", "")
                .substring(0, 16)
                .toUpperCase(Locale.ROOT);
    em.persist(p);
    invoice.paidAmount = total;
    invoice.status =
        total.compareTo(invoice.amount) >= 0
            ? InvoiceStatus.PAID
            : InvoiceStatus.PARTIAL;
    em.flush();
    return p;
  }

  private BigDecimal calculate(Fee fee, Apartment a) {
    return money(
        switch (fee.calculation) {
          case AREA -> fee.unitPrice.multiply(a.area).setScale(0, RoundingMode.HALF_UP);
          case FIXED -> fee.unitPrice.setScale(0);
          case MANUAL -> BigDecimal.ZERO;
          case METERED, SUBSCRIPTION ->
              throw ApiException.bad(
                  "Khoản thu này cần được phát hành từ quy trình điện/nước hoặc internet.");
          case VEHICLE ->
              em
                  .createQuery("select v from Vehicle v where v.apartmentId = :id", Vehicle.class)
                  .setParameter("id", a.id)
                  .getResultList()
                  .stream()
                  .map(
                      v ->
                          v.type == VehicleType.CAR
                              ? new BigDecimal("1200000")
                              : new BigDecimal("70000"))
                  .reduce(BigDecimal.ZERO, BigDecimal::add);
        },
        false);
  }

  private void validateFee(FeeBody body) {
    try {
      int year = YearMonth.parse(body.period()).getYear();
      if (year < 2000 || year > 2200) throw new IllegalArgumentException();
    } catch (Exception e) {
      throw ApiException.bad("Kỳ thu phải có định dạng yyyy-MM và nằm trong năm 2000–2200.");
    }
    BigDecimal price = money(body.unitPrice(), false);
    Calculation expected =
        switch (body.type()) {
          case SERVICE, MANAGEMENT -> Calculation.AREA;
          case PARKING -> Calculation.VEHICLE;
          case CONTRIBUTION -> Calculation.FIXED;
          case ELECTRICITY, WATER, INTERNET -> Calculation.MANUAL;
        };
    if (body.calculation() != expected)
      throw ApiException.bad("Phương thức tính không phù hợp với loại khoản thu.");
    if (body.type() == FeeType.SERVICE
        && (price.compareTo(new BigDecimal("2500")) < 0
            || price.compareTo(new BigDecimal("16500")) > 0))
      throw ApiException.bad("Phí dịch vụ phải từ 2.500 đến 16.500 đồng/m².");
    if (body.type() == FeeType.MANAGEMENT && price.compareTo(new BigDecimal("7000")) < 0)
      throw ApiException.bad("Phí quản lý phải từ 7.000 đồng/m².");
  }

  private List<Invoice> lockedInvoices(long feeId) {
    return em.createQuery(
            "select i from Invoice i where i.feeId = :id order by i.id", Invoice.class)
        .setParameter("id", feeId)
        .setLockMode(LockModeType.PESSIMISTIC_WRITE)
        .getResultList();
  }

  private Invoice lockedInvoice(long id) {
    // Khóa khoản thu trước hóa đơn để thu tiền, sửa và xóa dùng cùng thứ tự khóa.
    List<Long> feeIds =
        em.createQuery("select i.feeId from Invoice i where i.id = :id", Long.class)
            .setParameter("id", id)
            .getResultList();
    if (feeIds.isEmpty()
        || em.find(Fee.class, feeIds.getFirst(), LockModeType.PESSIMISTIC_WRITE) == null)
      throw ApiException.missing("Không tìm thấy hóa đơn.");
    Invoice invoice = em.find(Invoice.class, id, LockModeType.PESSIMISTIC_WRITE);
    if (invoice == null) throw ApiException.missing("Không tìm thấy hóa đơn.");
    em.refresh(invoice, LockModeType.PESSIMISTIC_WRITE);
    return invoice;
  }

  private void ensureNoPayments(List<Invoice> invoices) {
    if (invoices.stream().anyMatch(i -> i.paidAmount.signum() > 0))
      throw ApiException.conflict("Khoản thu đã phát sinh thanh toán nên không thể sửa hoặc xóa.");
  }

  private BigDecimal money(BigDecimal value, boolean positive) {
    if (value == null
        || value.stripTrailingZeros().scale() > 0
        || value.compareTo(MAX_MONEY) > 0
        || (positive ? value.signum() <= 0 : value.signum() < 0))
      throw ApiException.bad(
          positive
              ? "Số tiền phải là số nguyên dương, không quá 999.999.999.999 đồng."
              : "Số tiền phải là số nguyên không âm, không quá 999.999.999.999 đồng.");
    return value.setScale(0);
  }

  private <T> T required(Class<T> type, long id, String label) {
    T entity = em.find(type, id);
    if (entity == null)
      throw ApiException.missing("Không tìm thấy " + label.toLowerCase(Locale.ROOT) + ".");
    return entity;
  }

  private long count(String query, String value, Long id) {
    return em.createQuery(query, Long.class)
        .setParameter("value", value)
        .setParameter("id", id == null ? -1L : id)
        .getSingleResult();
  }

  private static String clean(String value) {
    return value == null ? "" : value.trim();
  }

  private static String normalizedCode(String value) {
    return value.trim().replaceAll("\\s+", "").toUpperCase(Locale.ROOT);
  }
}
