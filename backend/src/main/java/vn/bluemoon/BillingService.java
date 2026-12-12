/* Tính phí điện/nước theo bậc, phát hành hóa đơn từ chỉ số và tính internet trả trước theo chu kỳ đã đăng ký. */
package vn.bluemoon;

import static vn.bluemoon.BillingModel.*;
import static vn.bluemoon.BillingTypes.*;
import static vn.bluemoon.Model.*;

import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import jakarta.persistence.EntityManager;
import jakarta.persistence.LockModeType;
import java.math.BigDecimal;
import java.math.RoundingMode;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.time.Instant;
import java.time.LocalDate;
import java.time.YearMonth;
import java.time.temporal.ChronoUnit;
import java.util.*;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
@Transactional
public class BillingService {
  private static final BigDecimal MAX_MONEY = new BigDecimal("999999999999");
  private static final BigDecimal MAX_READING = new BigDecimal("999999999999999.999");
  private final EntityManager em;
  private final ObjectMapper json;

  public BillingService(EntityManager em, ObjectMapper json) {
    this.em = em;
    this.json = json;
  }

  public Setup setup() {
    return new Setup(
        all("UtilityTariff", UtilityTariff.class),
        all("UtilityMeter", UtilityMeter.class),
        all("InternetPlan", InternetPlan.class),
        all("InternetSubscription", InternetSubscription.class));
  }

  public UtilityTariff createTariff(TariffBody b) {
    utilityType(b.type());
    List<Tier> tiers = validateTiers(b.tiers());
    UtilityTariff t = new UtilityTariff();
    t.type = b.type();
    t.name = b.name().trim();
    t.effectiveFrom = b.effectiveFrom();
    t.tiersJson = encode(tiers);
    t.vatPercent = percent(b.vatPercent());
    t.otherFeePercent = percent(b.otherFeePercent());
    em.persist(t);
    em.flush();
    return t;
  }

  public UtilityMeter createMeter(MeterBody b) {
    utilityType(b.type());
    lockApartment(b.apartmentId());
    if (em.createQuery("select count(m) from UtilityMeter m where m.serial = :s", Long.class)
            .setParameter("s", b.serial().trim())
            .getSingleResult()
        > 0) throw ApiException.conflict("Số hiệu công tơ đã tồn tại.");
    UtilityMeter m = new UtilityMeter();
    m.apartmentId = b.apartmentId();
    m.type = b.type();
    m.serial = b.serial().trim();
    m.initialReading = reading(b.initialReading());
    m.installedOn = b.installedOn();
    checkMeterOverlap(m);
    ensureNoPublishedMeterChange(m.apartmentId, m.type, m.installedOn, null);
    em.persist(m);
    em.flush();
    return m;
  }

  public UtilityMeter retireMeter(long id, MeterRetirementBody b) {
    UtilityMeter found = required(UtilityMeter.class, id, "công tơ");
    lockApartment(found.apartmentId);
    UtilityMeter m = required(UtilityMeter.class, id, "công tơ");
    em.refresh(m, LockModeType.PESSIMISTIC_WRITE);
    if (!b.retiredOn().isAfter(m.installedOn))
      throw ApiException.bad(
          "Ngày ngừng công tơ phải sau ngày lắp đặt; ngày ngừng không tính sử dụng.");
    if (Objects.equals(m.retiredOn, b.retiredOn())) return m;
    ensureNoPublishedMeterChange(
        m.apartmentId,
        m.type,
        m.retiredOn == null || b.retiredOn().isBefore(m.retiredOn) ? b.retiredOn() : m.retiredOn,
        m.retiredOn == null
            ? null
            : b.retiredOn().isAfter(m.retiredOn) ? b.retiredOn() : m.retiredOn);
    m.retiredOn = b.retiredOn();
    checkMeterOverlap(m);
    em.flush();
    return m;
  }

  public BatchView createBatch(long userId, BatchBody b) {
    utilityType(b.type());
    YearMonth ym = period(b.period());
    dueDate(ym, b.dueDate());
    lockApartments();
    ensureNoFee(b.type(), b.period());
    if (!em.createQuery(
            "select b.id from UtilityBatch b where b.type = :t and b.period = :p", Long.class)
        .setParameter("t", b.type())
        .setParameter("p", b.period())
        .getResultList()
        .isEmpty()) throw ApiException.conflict("Đã có kỳ ghi chỉ số này. Hãy mở kỳ hiện có.");
    UtilityTariff tariff = applicableTariff(b.tariffId(), b.type(), ym);
    UtilityBatch batch = new UtilityBatch();
    batch.type = b.type();
    batch.period = b.period();
    batch.tariffId = tariff.id;
    batch.dueDate = b.dueDate();
    batch.createdBy = userId;
    batch.createdAt = Instant.now();
    em.persist(batch);
    em.flush();
    syncDraft(batch);
    return batchView(batch);
  }

  public List<BatchView> batches(String value) {
    period(value);
    List<UtilityBatch> batches =
        em.createQuery(
                "select b from UtilityBatch b where b.period = :p order by b.type",
                UtilityBatch.class)
            .setParameter("p", value)
            .getResultList();
    List<BatchView> result = new ArrayList<>();
    for (UtilityBatch b : batches) result.add(batch(b.id));
    return result;
  }

  public BatchView batch(long id) {
    UtilityBatch b = lockedBatch(id);
    if (b.status == BatchStatus.DRAFT) syncDraft(b);
    return batchView(b);
  }

  public BatchView updateBatch(long id, BatchSettingsBody body) {
    UtilityBatch b = lockedBatch(id);
    draft(b);
    YearMonth ym = period(b.period);
    dueDate(ym, body.dueDate());
    b.tariffId = applicableTariff(body.tariffId(), b.type, ym).id;
    b.dueDate = body.dueDate();
    syncDraft(b);
    return batchView(b);
  }

  public BatchView saveReadings(long id, ReadingsBody body) {
    UtilityBatch b = lockedBatch(id);
    draft(b);
    syncDraft(b);
    Map<Long, UtilityReading> byMeter = new HashMap<>();
    readings(b.id).forEach(r -> byMeter.put(r.meterId, r));
    Set<Long> seen = new HashSet<>();
    for (ReadingInput input : body.readings()) {
      if (!seen.add(input.meterId()))
        throw ApiException.bad("Một công tơ xuất hiện nhiều lần trong dữ liệu gửi.");
      UtilityReading r = byMeter.get(input.meterId());
      if (r == null) throw ApiException.bad("Công tơ không thuộc kỳ ghi chỉ số này.");
      BigDecimal next = input.currentValue() == null ? null : reading(input.currentValue());
      if (next != null && next.compareTo(r.previousValue) < 0)
        throw ApiException.bad(
            "Chỉ số mới của công tơ phải lớn hơn hoặc bằng chỉ số đầu kỳ. Hãy khai báo công tơ thay"
                + " thế nếu đã thay đồng hồ.");
      r.currentValue = next;
    }
    em.flush();
    return batchView(b);
  }

  public BatchView preview(long id) {
    return batch(id);
  }

  // Chỉ phát hành từ bản xem trước còn khớp; lưu cách tính đã chốt để giữ lịch sử.
  public BatchView publish(long id, PublishBody body) {
    UtilityBatch b = lockedBatch(id);
    if (b.status == BatchStatus.PUBLISHED) return batchView(b);
    lockApartments();
    syncDraft(b);
    BatchView view = batchView(b);
    if (view.missingCount() > 0)
      throw ApiException.bad("Còn " + view.missingCount() + " công tơ chưa nhập chỉ số mới.");
    if (!view.canPublish())
      throw ApiException.conflict(
          "Kỳ ghi số chưa thể phát hành. Hãy kiểm tra cảnh báo và kỳ đã phát hành sau đó.");
    if (!sameToken(body.previewToken(), view.previewToken()))
      throw ApiException.conflict("Dữ liệu đã thay đổi. Hãy xem trước lại trước khi phát hành.");
    if (!view.warnings().isEmpty() && !body.acknowledgeWarnings())
      throw ApiException.bad(
          "Có cảnh báo tiêu thụ bất thường. Hãy kiểm tra và xác nhận trước khi phát hành.");
    ensureNoFee(b.type, b.period);
    Fee fee =
        newFee(
            b.type,
            Calculation.METERED,
            b.period,
            b.dueDate,
            (b.type == FeeType.ELECTRICITY ? "Tiền điện " : "Tiền nước ") + b.period);
    Map<Long, List<ReadingView>> groups = groupReadings(view.readings());
    List<Tier> tiers = decodeTiers(view.tariff().tiersJson);
    for (Map.Entry<Long, List<ReadingView>> entry : groups.entrySet()) {
      BigDecimal usage =
          entry.getValue().stream()
              .map(ReadingView::usage)
              .reduce(BigDecimal.ZERO, BigDecimal::add);
      Charge charge = charge(view.tariff(), tiers, usage);
      Map<String, Object> snapshot = new LinkedHashMap<>();
      snapshot.put("kind", "METERED");
      snapshot.put("period", b.period);
      snapshot.put("type", b.type);
      snapshot.put(
          "tariff",
          Map.of(
              "id",
              view.tariff().id,
              "name",
              view.tariff().name,
              "tiers",
              tiers,
              "vatPercent",
              view.tariff().vatPercent,
              "otherFeePercent",
              view.tariff().otherFeePercent));
      snapshot.put(
          "readings",
          entry.getValue().stream()
              .map(
                  r ->
                      Map.of(
                          "serial",
                          r.serial(),
                          "previousValue",
                          r.previousValue(),
                          "currentValue",
                          r.currentValue(),
                          "usage",
                          r.usage()))
              .toList());
      snapshot.put("usage", usage);
      snapshot.put("net", charge.net());
      snapshot.put("vat", charge.vat());
      snapshot.put("other", charge.otherFee());
      snapshot.put("total", charge.total());
      invoice(fee.id, entry.getKey(), charge.total(), encode(snapshot));
    }
    b.status = BatchStatus.PUBLISHED;
    b.feeId = fee.id;
    b.publishedAt = Instant.now();
    em.flush();
    return batchView(b);
  }

  public InternetPlan savePlan(Long id, PlanBody b) {
    // All internet mutations and publication take the same stable apartment lock order.
    lockApartments();
    InternetPlan p =
        id == null ? new InternetPlan() : required(InternetPlan.class, id, "gói internet");
    if (id != null) em.refresh(p, LockModeType.PESSIMISTIC_WRITE);
    p.name = b.name().trim();
    p.provider = b.provider().trim();
    p.termMonths = internetTerm(b.termMonths());
    p.monthlyPrice = b.monthlyPrice() == null ? null : money(b.monthlyPrice(), true);
    // Retain the old monthly-price API, but never divide an exact package price into an
    // invented average. A cycle price is the authoritative whole-VND contract amount.
    if (p.monthlyPrice != null)
      money(p.monthlyPrice.multiply(BigDecimal.valueOf(p.termMonths)), true);
    p.cyclePrice = cyclePrice(b.cyclePrice(), p.monthlyPrice, p.termMonths);
    p.description = clean(b.description());
    p.active = b.active() == null || b.active();
    if (id == null) em.persist(p);
    em.flush();
    return p;
  }

  public InternetSubscription createSubscription(SubscriptionBody b) {
    lockApartment(b.apartmentId());
    InternetPlan p = required(InternetPlan.class, b.planId(), "gói internet");
    em.refresh(p, LockModeType.PESSIMISTIC_READ);
    if (!p.active) throw ApiException.bad("Gói internet đã ngừng nhận đăng ký mới.");
    InternetSubscription s = new InternetSubscription();
    s.apartmentId = b.apartmentId();
    s.planId = b.planId();
    // Subscription terms are a contract: catalog edits apply only to new registrations.
    s.planName = p.name;
    s.provider = p.provider;
    s.termMonths = p.termMonths;
    s.monthlyPrice = p.monthlyPrice;
    s.cyclePrice = cyclePrice(p.cyclePrice, p.monthlyPrice, p.termMonths);
    s.startDate = b.startDate();
    s.endDate = b.endDate();
    subscriptionDates(s);
    checkSubscriptionOverlap(s);
    ensureNoLegacyInternetChange(s.startDate, s.endDate);
    em.persist(s);
    em.flush();
    return s;
  }

  public InternetSubscription endSubscription(long id, SubscriptionEndBody b) {
    InternetSubscription found = required(InternetSubscription.class, id, "đăng ký internet");
    lockApartment(found.apartmentId);
    InternetSubscription s = required(InternetSubscription.class, id, "đăng ký internet");
    em.refresh(s, LockModeType.PESSIMISTIC_WRITE);
    if (Objects.equals(s.endDate, b.endDate())) return s;
    LocalDate previousEnd = s.endDate;
    s.endDate = b.endDate();
    subscriptionDates(s);
    checkSubscriptionOverlap(s);
    LocalDate changedFrom =
        previousEnd == null
            ? s.endDate
            : s.endDate == null
                ? previousEnd
                : previousEnd.isBefore(s.endDate) ? previousEnd : s.endDate;
    LocalDate changedTo =
        previousEnd == null || s.endDate == null
            ? null
            : previousEnd.isAfter(s.endDate) ? previousEnd : s.endDate;
    ensureNoLegacyInternetChange(changedFrom, changedTo);
    ensureIssuedInternetCyclesRetained(s);
    em.flush();
    return s;
  }

  public InternetPreview internetPreview(String p, LocalDate due) {
    YearMonth ym = period(p);
    dueDate(ym, due);
    return internetDraft(ym, due).view();
  }

  public InternetPreview publishInternet(InternetPublishBody b) {
    YearMonth ym = period(b.period());
    dueDate(ym, b.dueDate());
    // Registration changes and publication use the same lock. The second simultaneous
    // publisher therefore sees the first one's immutable cycles and cannot charge twice.
    lockApartments();
    InternetDraft draft = internetDraft(ym, b.dueDate());
    if (draft.view().pendingTotal().signum() == 0) {
      if (draft.view().published()) return draft.view();
      throw ApiException.bad("Không có chu kỳ internet đến hạn bắt đầu trong tháng này.");
    }
    if (!sameToken(b.previewToken(), draft.view().previewToken()))
      throw ApiException.conflict(
          "Đăng ký hoặc các khoản đã phát hành đã thay đổi. Hãy xem trước lại trước khi phát"
              + " hành.");
    Fee existing = internetFee(b.period());
    if (existing != null && existing.calculation != Calculation.SUBSCRIPTION)
      throw ApiException.conflict(
          "Tháng này đã có khoản thu internet cũ; không thể phát hành trùng.");
    boolean supplement = draft.view().issuedTotal().signum() > 0;
    Fee fee =
        newFee(
            FeeType.INTERNET,
            Calculation.SUBSCRIPTION,
            b.period(),
            b.dueDate(),
            "Internet " + b.period() + (supplement ? " · Bổ sung" : ""),
            supplement ? "INTERNET|" + b.period() + "|SUPPLEMENT|" + UUID.randomUUID() : null);
    for (InternetRow row : draft.view().rows()) {
      if (row.pendingAmount().signum() == 0) continue;
      List<InternetSegment> cycles = draft.segments().get(row.apartmentId());
      Map<String, Object> snapshot = new LinkedHashMap<>();
      snapshot.put("kind", "SUBSCRIPTION");
      snapshot.put("billingMode", "PREPAID_CYCLE");
      snapshot.put("period", b.period());
      snapshot.put("type", FeeType.INTERNET);
      snapshot.put("apartmentCode", row.apartmentCode());
      snapshot.put(
          "planNames",
          String.join(", ", cycles.stream().map(InternetSegment::planName).distinct().toList()));
      snapshot.put(
          "providers",
          String.join(", ", cycles.stream().map(InternetSegment::provider).distinct().toList()));
      snapshot.put("cycles", cycles.size());
      snapshot.put("days", cycles.stream().mapToInt(InternetSegment::days).sum());
      snapshot.put("segments", cycles);
      snapshot.put("net", row.pendingAmount());
      snapshot.put("total", row.pendingAmount());
      invoice(fee.id, row.apartmentId(), row.pendingAmount(), encode(snapshot));
    }
    em.flush();
    return internetDraft(ym, fee.dueDate).view();
  }

  private BatchView batchView(UtilityBatch batch) {
    UtilityTariff tariff = required(UtilityTariff.class, batch.tariffId, "biểu giá");
    List<UtilityReading> saved = readings(batch.id);
    List<Long> meterIds = saved.stream().map(r -> r.meterId).toList();
    Map<Long, MeterSummary> meters = meterSummaries(meterIds);
    Map<Long, PriorClosing> closings = priorClosings(meterIds, batch.period);
    YearMonth ym = period(batch.period);
    List<ReadingView> views = new ArrayList<>();
    List<String> warnings = new ArrayList<>();
    long missing = 0;
    boolean invalid = false;
    for (UtilityReading r : saved) {
      MeterSummary meter = meters.get(r.meterId);
      if (meter == null) throw ApiException.missing("Không tìm thấy công tơ.");
      String code = meter.apartmentCode();
      BigDecimal usage = r.currentValue == null ? null : r.currentValue.subtract(r.previousValue);
      PriorClosing closing = closings.get(r.meterId);
      BigDecimal previousUsage = closing == null ? null : closing.current().subtract(closing.previous());
      String warning = null;
      boolean missingPrevious =
          batch.status == BatchStatus.DRAFT
              && meter.installedOn().isBefore(ym.atDay(1))
              && (closing == null || !closing.period().equals(ym.minusMonths(1).toString()));
      if (usage == null) missing++;
      if (missingPrevious) {
        warning =
            "Chưa chốt chỉ số tháng trước. Hãy phát hành kỳ trước trước khi phát hành kỳ này.";
        invalid = true;
      } else if (usage != null && usage.signum() < 0) {
        warning = "Chỉ số mới thấp hơn chỉ số đầu kỳ.";
        invalid = true;
      } else if (usage != null
          && previousUsage != null
          && previousUsage.signum() > 0
          && usage.compareTo(previousUsage.multiply(new BigDecimal("3"))) > 0)
        warning = "Tiêu thụ lớn hơn 3 lần kỳ trước.";
      if (warning != null) warnings.add("Căn " + code + " – " + meter.serial() + ": " + warning);
      views.add(
          new ReadingView(
              r.id,
              meter.id(),
              meter.apartmentId(),
              code,
              meter.serial(),
              r.previousValue,
              r.currentValue,
              usage,
              previousUsage,
              null,
              warning,
              null));
    }
    Map<Long, List<ReadingView>> groups = groupReadings(views);
    Map<Long, BigDecimal> amounts = new HashMap<>();
    List<Tier> tiers = decodeTiers(tariff.tiersJson);
    BigDecimal total = BigDecimal.ZERO;
    for (Map.Entry<Long, List<ReadingView>> entry : groups.entrySet()) {
      if (entry.getValue().stream().anyMatch(r -> r.usage() == null || r.usage().signum() < 0))
        continue;
      BigDecimal usage =
          entry.getValue().stream()
              .map(ReadingView::usage)
              .reduce(BigDecimal.ZERO, BigDecimal::add);
      BigDecimal amount = charge(tariff, tiers, usage).total();
      amounts.put(entry.getKey(), amount);
      total = total.add(amount);
    }
    List<ReadingView> priced =
        views.stream()
            .map(
                r ->
                    new ReadingView(
                        r.id(),
                        r.meterId(),
                        r.apartmentId(),
                        r.apartmentCode(),
                        r.serial(),
                        r.previousValue(),
                        r.currentValue(),
                        r.usage(),
                        r.previousUsage(),
                        groups.get(r.apartmentId()).size() == 1
                            ? amounts.get(r.apartmentId())
                            : null,
                        r.warning(),
                        amounts.get(r.apartmentId())))
            .sorted(
                Comparator.comparing(ReadingView::apartmentCode, this::compareCodes)
                    .thenComparing(ReadingView::serial))
            .toList();
    boolean later = hasLaterPublished(batch.type, batch.period);
    if (later && batch.status == BatchStatus.DRAFT)
      warnings.add("Đã phát hành kỳ sau; không thể phát hành ngược kỳ.");
    boolean canPublish =
        batch.status == BatchStatus.DRAFT
            && missing == 0
            && !invalid
            && !later
            && !priced.isEmpty();
    String token =
        token(
            List.of(
                batch.id, batch.type, batch.period, batch.tariffId, batch.dueDate, tariff, priced));
    return new BatchView(
        batch, tariff, priced, total, missing, List.copyOf(warnings), token, canPublish);
  }

  /** Re-evaluate draft membership and baselines after setup or a previous period changes. */
  private void syncDraft(UtilityBatch b) {
    YearMonth ym = period(b.period);
    List<UtilityMeter> meters =
        em.createQuery(
                "select m from UtilityMeter m where m.type = :t and m.installedOn < :end and"
                    + " (m.retiredOn is null or m.retiredOn > :start) order by m.id",
                UtilityMeter.class)
            .setParameter("t", b.type)
            .setParameter("end", ym.plusMonths(1).atDay(1))
            .setParameter("start", ym.atDay(1))
            .getResultList();
    Map<Long, UtilityReading> existing = new HashMap<>();
    readings(b.id).forEach(r -> existing.put(r.meterId, r));
    Map<Long, PriorClosing> closings = priorClosings(meters.stream().map(m -> m.id).toList(), b.period);
    for (UtilityMeter meter : meters) {
      UtilityReading r = existing.remove(meter.id);
      if (r == null) {
        r = new UtilityReading();
        r.batchId = b.id;
        r.meterId = meter.id;
      }
      PriorClosing closing = closings.get(meter.id);
      r.previousValue = closing == null ? meter.initialReading : closing.current();
      if (r.id == null) em.persist(r);
      // A preceding period may have been published since this draft was last saved.
      // Clear an incompatible draft entry instead of violating the database reading check.
      if (r.currentValue != null && r.currentValue.compareTo(r.previousValue) < 0)
        r.currentValue = null;
    }
    existing.values().forEach(em::remove);
    em.flush();
  }

  private record MeterSummary(Long id, Long apartmentId, String apartmentCode, String serial,
      LocalDate installedOn) {}

  private Map<Long, MeterSummary> meterSummaries(List<Long> meterIds) {
    if (meterIds.isEmpty()) return Map.of();
    Map<Long, MeterSummary> result = new HashMap<>();
    // Select scalar fields together: a reading's lazy meter/apartment associations must not
    // trigger one find/code query for every row in a large building.
    for (Object[] row : em.createQuery(
            "select m.id,m.apartmentId,a.code,m.serial,m.installedOn from UtilityMeter m,"
                + " Apartment a where m.apartmentId = a.id and m.id in :meters", Object[].class)
        .setParameter("meters", meterIds).getResultList())
      result.put((Long) row[0], new MeterSummary((Long) row[0], (Long) row[1],
          (String) row[2], (String) row[3], (LocalDate) row[4]));
    return result;
  }

  private record PriorClosing(BigDecimal previous, BigDecimal current, String period) {}

  private Map<Long, PriorClosing> priorClosings(List<Long> meterIds, String period) {
    if (meterIds.isEmpty()) return Map.of();
    Map<Long, PriorClosing> result = new HashMap<>();
    // Only the latest published closing per meter is needed, regardless of history length.
    // The same closing supplies the baseline, comparison usage, and previous-month warning.
    for (Object[] row : em.createQuery(
            "select r.meterId,r.previousValue,r.currentValue,b.period from UtilityReading r,"
                + " UtilityBatch b where r.batchId = b.id and r.meterId in :meters"
                + " and b.status = :status and b.period < :period and b.period ="
                + " (select max(pb.period) from UtilityReading pr, UtilityBatch pb"
                + " where pr.batchId = pb.id and pr.meterId = r.meterId"
                + " and pb.status = :status and pb.period < :period)", Object[].class)
        .setParameter("meters", meterIds)
        .setParameter("status", BatchStatus.PUBLISHED)
        .setParameter("period", period).getResultList())
      result.put((Long) row[0], new PriorClosing((BigDecimal) row[1],
          (BigDecimal) row[2], (String) row[3]));
    return result;
  }

  private List<UtilityReading> readings(long batchId) {
    return em.createQuery(
            "select r from UtilityReading r where r.batchId = :id order by r.meterId",
            UtilityReading.class)
        .setParameter("id", batchId)
        .getResultList();
  }

  private boolean hasLaterPublished(FeeType type, String period) {
    return em.createQuery(
                "select count(b) from UtilityBatch b where b.type = :t and b.status = :s and"
                    + " b.period > :p",
                Long.class)
            .setParameter("t", type)
            .setParameter("s", BatchStatus.PUBLISHED)
            .setParameter("p", period)
            .getSingleResult()
        > 0;
  }

  private UtilityTariff applicableTariff(long id, FeeType type, YearMonth period) {
    UtilityTariff t = required(UtilityTariff.class, id, "biểu giá");
    if (t.type != type || t.effectiveFrom.isAfter(period.atDay(1)))
      throw ApiException.bad("Biểu giá phải đúng dịch vụ và có hiệu lực từ đầu kỳ hoặc trước đó.");
    return t;
  }

  private record Charge(BigDecimal net, BigDecimal vat, BigDecimal otherFee, BigDecimal total) {}

  // Tính lũy tiến; VAT và phụ phí tính độc lập trên tiền gốc trước khi làm tròn.
  private Charge charge(UtilityTariff tariff, List<Tier> tiers, BigDecimal usage) {
    BigDecimal base = BigDecimal.ZERO, previous = BigDecimal.ZERO, remaining = usage;
    for (Tier tier : tiers) {
      if (remaining.signum() <= 0) break;
      BigDecimal take =
          tier.upperLimit() == null
              ? remaining
              : remaining.min(tier.upperLimit().subtract(previous));
      base = base.add(take.multiply(tier.unitPrice()));
      remaining = remaining.subtract(take);
      if (tier.upperLimit() != null) previous = tier.upperLimit();
    }
    BigDecimal net = base.setScale(0, RoundingMode.HALF_UP);
    BigDecimal vat =
        base.multiply(tariff.vatPercent).movePointLeft(2).setScale(0, RoundingMode.HALF_UP);
    BigDecimal other =
        base.multiply(tariff.otherFeePercent).movePointLeft(2).setScale(0, RoundingMode.HALF_UP);
    return new Charge(net, vat, other, money(net.add(vat).add(other), false));
  }

  private record InternetSegment(
      Long subscriptionId,
      Long planId,
      String planName,
      String provider,
      int termMonths,
      BigDecimal monthlyPrice,
      BigDecimal cyclePrice,
      LocalDate startDate,
      LocalDate endDate,
      int days,
      BigDecimal amount) {}

  private record InternetDraft(InternetPreview view, Map<Long, List<InternetSegment>> segments) {}

  private static final class InternetAmounts {
    final Set<String> names = new LinkedHashSet<>();
    final Set<String> providers = new LinkedHashSet<>();
    int cycles;
    int days;
    BigDecimal issued = BigDecimal.ZERO;
    BigDecimal pending = BigDecimal.ZERO;
  }

  private InternetDraft internetDraft(YearMonth ym, LocalDate due) {
    LocalDate start = ym.atDay(1), end = ym.plusMonths(1).atDay(1);
    Map<Long, InternetAmounts> amounts = new TreeMap<>();
    Set<String> chargedCycles = new HashSet<>();
    List<Fee> issuedFees = internetFees(ym.toString());
    for (Invoice invoice : internetInvoices(ym.toString())) {
      var node = internetSnapshot(invoice);
      InternetAmounts apt =
          amounts.computeIfAbsent(invoice.apartmentId, key -> new InternetAmounts());
      apt.names.add(node.path("planNames").asText());
      if (!node.path("providers").asText().isBlank())
        apt.providers.add(node.path("providers").asText());
      apt.cycles += node.path("cycles").asInt(node.path("segments").size());
      apt.days += node.path("days").asInt();
      apt.issued = apt.issued.add(invoice.amount);
      for (var segment : node.path("segments")) {
        if ("PREPAID_CYCLE".equals(node.path("billingMode").asText())) {
          chargedCycles.add(
              cycleKey(
                  segment.path("subscriptionId").asLong(),
                  LocalDate.parse(segment.path("startDate").asText())));
        } else {
          // Old prorated invoices are historical obligations, not a reason to re-bill
          // the migrated subscription for a second full cycle in the same month.
          long subscriptionId = segment.path("subscriptionId").asLong();
          InternetSubscription old = em.find(InternetSubscription.class, subscriptionId);
          if (old != null) {
            LocalDate cycle = firstInternetCycle(old, start);
            while (cycle.isBefore(end)) {
              chargedCycles.add(cycleKey(subscriptionId, cycle));
              cycle = cycle.plusDays(old.termMonths * 30L);
            }
          }
        }
      }
    }
    List<InternetSubscription> subscriptions =
        em.createQuery(
                "select s from InternetSubscription s where s.startDate < :end and (s.endDate is"
                    + " null or s.endDate > :start) order by s.apartmentId,s.startDate,s.id",
                InternetSubscription.class)
            .setParameter("end", end)
            .setParameter("start", start)
            .getResultList();
    Map<Long, List<InternetSegment>> segments = new TreeMap<>();
    for (InternetSubscription s : subscriptions) {
      int cycleDays = internetTerm(s.termMonths) * 30;
      BigDecimal amount = cyclePrice(s.cyclePrice, s.monthlyPrice, s.termMonths);
      LocalDate cycleStart = firstInternetCycle(s, start);
      // The calendar month is only the collection bucket. Each contract cycle always
      // lasts 30/90/180/360 days and is payable in full when that cycle begins.
      while (cycleStart.isBefore(end) && (s.endDate == null || cycleStart.isBefore(s.endDate))) {
        if (!chargedCycles.contains(cycleKey(s.id, cycleStart))) {
          InternetSegment segment =
              new InternetSegment(
                  s.id,
                  s.planId,
                  s.planName,
                  s.provider,
                  s.termMonths,
                  s.monthlyPrice,
                  amount,
                  cycleStart,
                  cycleStart.plusDays(cycleDays),
                  cycleDays,
                  amount);
          segments.computeIfAbsent(s.apartmentId, key -> new ArrayList<>()).add(segment);
          InternetAmounts apt =
              amounts.computeIfAbsent(s.apartmentId, key -> new InternetAmounts());
          apt.names.add(s.planName);
          apt.providers.add(s.provider);
          apt.cycles++;
          apt.days += cycleDays;
          apt.pending = apt.pending.add(amount);
        }
        cycleStart = cycleStart.plusDays(cycleDays);
      }
    }
    List<InternetRow> rows = new ArrayList<>();
    BigDecimal issuedTotal = BigDecimal.ZERO, pendingTotal = BigDecimal.ZERO;
    for (var entry : amounts.entrySet()) {
      InternetAmounts apt = entry.getValue();
      BigDecimal amount = money(apt.issued.add(apt.pending), false);
      rows.add(
          new InternetRow(
              entry.getKey(),
              apartmentCode(entry.getKey()),
              String.join(", ", apt.names),
              String.join(", ", apt.providers),
              apt.cycles,
              apt.days,
              amount,
              apt.issued,
              apt.pending));
      issuedTotal = issuedTotal.add(apt.issued);
      pendingTotal = pendingTotal.add(apt.pending);
    }
    rows.sort(Comparator.comparing(InternetRow::apartmentCode, this::compareCodes));
    String token = token(List.of(ym.toString(), due, segments, rows));
    boolean published = !issuedFees.isEmpty() && pendingTotal.signum() == 0;
    Long feeId = issuedFees.isEmpty() ? null : issuedFees.getLast().id;
    return new InternetDraft(
        new InternetPreview(
            ym.toString(),
            due,
            List.copyOf(rows),
            issuedTotal.add(pendingTotal),
            issuedTotal,
            pendingTotal,
            token,
            published,
            feeId),
        segments);
  }

  // Làm tròn lên số chu kỳ đã qua để không thu lại chu kỳ bắt đầu trước kỳ đang xem.
  private LocalDate firstInternetCycle(InternetSubscription subscription, LocalDate from) {
    long days = internetTerm(subscription.termMonths) * 30L;
    long elapsed = Math.max(0, ChronoUnit.DAYS.between(subscription.startDate, from));
    return subscription.startDate.plusDays(((elapsed + days - 1) / days) * days);
  }

  private String cycleKey(long subscriptionId, LocalDate start) {
    return subscriptionId + "|" + start;
  }

  private List<Fee> internetFees(String period) {
    return em.createQuery(
            "select f from Fee f where f.type = :t and f.calculation = :c and f.period = :p order"
                + " by f.id",
            Fee.class)
        .setParameter("t", FeeType.INTERNET)
        .setParameter("c", Calculation.SUBSCRIPTION)
        .setParameter("p", period)
        .getResultList();
  }

  private List<Invoice> internetInvoices(String period) {
    String clause = period == null ? "" : " and f.period = :p";
    var query =
        em.createQuery(
                "select i from Invoice i, Fee f where i.feeId = f.id and f.type = :t and"
                    + " f.calculation = :c"
                    + clause
                    + " order by i.id",
                Invoice.class)
            .setParameter("t", FeeType.INTERNET)
            .setParameter("c", Calculation.SUBSCRIPTION);
    if (period != null) query.setParameter("p", period);
    return query.getResultList();
  }

  private com.fasterxml.jackson.databind.JsonNode internetSnapshot(Invoice invoice) {
    try {
      return json.readTree(invoice.billingDetails);
    } catch (Exception e) {
      throw new IllegalStateException("Invalid issued internet snapshot", e);
    }
  }

  private Fee internetFee(String period) {
    List<Fee> found =
        em.createQuery("select f from Fee f where f.businessKey = :k", Fee.class)
            .setParameter("k", FeeType.INTERNET.name() + "|" + period)
            .getResultList();
    return found.isEmpty() ? null : found.getFirst();
  }

  private Fee newFee(
      FeeType type, Calculation calculation, String period, LocalDate due, String name) {
    return newFee(type, calculation, period, due, name, null);
  }

  private Fee newFee(
      FeeType type,
      Calculation calculation,
      String period,
      LocalDate due,
      String name,
      String businessKey) {
    Fee f = new Fee();
    f.name = name;
    f.type = type;
    f.calculation = calculation;
    f.period = period;
    f.unitPrice = BigDecimal.ZERO;
    f.dueDate = due;
    f.mandatory = true;
    f.description = "";
    f.active = true;
    f.businessKey = businessKey == null ? type.name() + "|" + period : businessKey;
    em.persist(f);
    em.flush();
    return f;
  }

  private void invoice(Long feeId, Long apartmentId, BigDecimal amount, String snapshot) {
    if (snapshot.length() > 4000)
      throw ApiException.bad(
          "Chi tiết hóa đơn vượt giới hạn lưu trữ. Hãy giảm số đoạn dịch vụ trong kỳ.");
    Invoice i = new Invoice();
    i.feeId = feeId;
    i.apartmentId = apartmentId;
    i.amount = amount;
    i.billingDetails = snapshot;
    em.persist(i);
  }

  private void ensureNoFee(FeeType type, String period) {
    if (em.createQuery("select count(f) from Fee f where f.businessKey = :key", Long.class)
            .setParameter("key", type.name() + "|" + period)
            .getSingleResult()
        > 0)
      throw ApiException.conflict(
          "Đã có khoản thu của dịch vụ trong kỳ này. Không thể phát hành trùng hóa đơn.");
  }

  private void ensureNoPublishedMeterChange(
      long apartmentId, FeeType type, LocalDate from, LocalDate until) {
    List<String> periods =
        em.createQuery(
                "select b.period from UtilityBatch b where b.type = :t and b.status = :s",
                String.class)
            .setParameter("t", type)
            .setParameter("s", BatchStatus.PUBLISHED)
            .getResultList();
    for (String p : periods) {
      YearMonth ym = period(p);
      if (overlap(from, until, ym.atDay(1), ym.plusMonths(1).atDay(1)))
        throw ApiException.conflict(
            "Thay đổi công tơ ảnh hưởng kỳ đã phát hành. Hãy chọn ngày từ kỳ chưa phát hành.");
    }
  }

  private void ensureNoLegacyInternetChange(LocalDate from, LocalDate until) {
    List<Fee> fees =
        em.createQuery("select f from Fee f where f.type = :t", Fee.class)
            .setParameter("t", FeeType.INTERNET)
            .getResultList();
    for (Fee fee : fees) {
      YearMonth ym = period(fee.period);
      if (!overlap(from, until, ym.atDay(1), ym.plusMonths(1).atDay(1))) continue;
      boolean prepaid =
          fee.calculation == Calculation.SUBSCRIPTION
              && em
                  .createQuery("select i from Invoice i where i.feeId = :f", Invoice.class)
                  .setParameter("f", fee.id)
                  .getResultList()
                  .stream()
                  .allMatch(
                      i ->
                          "PREPAID_CYCLE".equals(internetSnapshot(i).path("billingMode").asText()));
      if (!prepaid)
        throw ApiException.conflict(
            "Thay đổi ảnh hưởng tháng internet theo cách tính cũ đã phát hành. Hãy chọn ngày từ kỳ"
                + " mới.");
    }
  }

  private void ensureIssuedInternetCyclesRetained(InternetSubscription subscription) {
    if (subscription.endDate == null) return;
    for (Invoice invoice : internetInvoices(null)) {
      var node = internetSnapshot(invoice);
      if (!"PREPAID_CYCLE".equals(node.path("billingMode").asText())) continue;
      for (var segment : node.path("segments")) {
        if (segment.path("subscriptionId").asLong() == subscription.id
            && !LocalDate.parse(segment.path("startDate").asText())
                .isBefore(subscription.endDate)) {
          throw ApiException.conflict(
              "Không thể lùi ngày ngừng để hủy chu kỳ đã phát hành. Chu kỳ đã bắt đầu phải thanh"
                  + " toán đủ.");
        }
      }
    }
  }

  private void checkMeterOverlap(UtilityMeter meter) {
    List<UtilityMeter> others =
        em.createQuery(
                "select m from UtilityMeter m where m.apartmentId = :a and m.type = :t",
                UtilityMeter.class)
            .setParameter("a", meter.apartmentId)
            .setParameter("t", meter.type)
            .getResultList();
    if (others.stream()
        .anyMatch(
            m ->
                !Objects.equals(m.id, meter.id)
                    && overlap(m.installedOn, m.retiredOn, meter.installedOn, meter.retiredOn)))
      throw ApiException.conflict(
          "Căn hộ đã có công tơ cùng dịch vụ trong khoảng ngày này. Hãy ngừng công tơ cũ trước.");
  }

  private void checkSubscriptionOverlap(InternetSubscription subscription) {
    List<InternetSubscription> others =
        em.createQuery(
                "select s from InternetSubscription s where s.apartmentId = :a",
                InternetSubscription.class)
            .setParameter("a", subscription.apartmentId)
            .getResultList();
    if (others.stream()
        .anyMatch(
            s ->
                !Objects.equals(s.id, subscription.id)
                    && overlap(
                        s.startDate, s.endDate, subscription.startDate, subscription.endDate)))
      throw ApiException.conflict(
          "Căn hộ đã có đăng ký internet trùng ngày. Hãy kết thúc gói cũ trước khi đăng ký gói"
              + " mới.");
  }

  private boolean overlap(LocalDate a, LocalDate b, LocalDate c, LocalDate d) {
    return (d == null || a.isBefore(d)) && (b == null || c.isBefore(b));
  }

  private int internetTerm(Integer term) {
    if (term == null || !Set.of(1, 3, 6, 12).contains(term))
      throw ApiException.bad(
          "Kỳ hạn internet chỉ gồm 1, 3, 6 hoặc 12 tháng; mỗi tháng là 30 ngày.");
    return term;
  }

  // Giá trọn chu kỳ là giá hợp đồng; giá mỗi tháng chỉ dùng để đọc đăng ký cũ.
  private BigDecimal cyclePrice(BigDecimal cyclePrice, BigDecimal monthlyPrice, int termMonths) {
    if (cyclePrice != null) return money(cyclePrice, true);
    if (monthlyPrice == null) throw ApiException.bad("Vui lòng nhập giá trọn gói internet.");
    return money(monthlyPrice.multiply(BigDecimal.valueOf(termMonths)), true);
  }

  private void subscriptionDates(InternetSubscription s) {
    if (s.startDate.getYear() < 2000
        || s.startDate.getYear() > 2200
        || (s.endDate != null && (s.endDate.getYear() < 2000 || s.endDate.getYear() > 2200)))
      throw ApiException.bad("Ngày đăng ký internet phải thuộc các năm từ 2000 đến 2200.");
    if (s.endDate != null && !s.endDate.isAfter(s.startDate))
      throw ApiException.bad(
          "Ngày ngừng internet phải sau ngày bắt đầu; chu kỳ đã bắt đầu vẫn thu đủ, không chia theo"
              + " ngày.");
  }

  private UtilityBatch lockedBatch(long id) {
    UtilityBatch b = em.find(UtilityBatch.class, id, LockModeType.PESSIMISTIC_WRITE);
    if (b == null) throw ApiException.missing("Không tìm thấy kỳ ghi chỉ số.");
    em.refresh(b, LockModeType.PESSIMISTIC_WRITE);
    return b;
  }

  private void draft(UtilityBatch b) {
    if (b.status != BatchStatus.DRAFT)
      throw ApiException.conflict("Kỳ đã phát hành không thể sửa chỉ số.");
  }

  private void lockApartment(long id) {
    if (em.find(Apartment.class, id, LockModeType.PESSIMISTIC_WRITE) == null)
      throw ApiException.missing("Không tìm thấy căn hộ.");
  }

  private void lockApartments() {
    em.createQuery("select a from Apartment a order by a.id", Apartment.class)
        .setLockMode(LockModeType.PESSIMISTIC_WRITE)
        .getResultList();
  }

  private String apartmentCode(long id) {
    return em.createQuery("select a.code from Apartment a where a.id = :id", String.class)
        .setParameter("id", id)
        .getSingleResult();
  }

  private <T> T required(Class<T> type, long id, String label) {
    T value = em.find(type, id);
    if (value == null) throw ApiException.missing("Không tìm thấy " + label + ".");
    return type.cast(org.hibernate.Hibernate.unproxy(value));
  }

  private <T> List<T> all(String entity, Class<T> type) {
    return em.createQuery("select e from " + entity + " e order by e.id", type).getResultList();
  }

  private Map<Long, List<ReadingView>> groupReadings(List<ReadingView> readings) {
    Map<Long, List<ReadingView>> result = new TreeMap<>();
    readings.forEach(r -> result.computeIfAbsent(r.apartmentId(), k -> new ArrayList<>()).add(r));
    return result;
  }

  private List<Tier> validateTiers(List<Tier> tiers) {
    if (tiers == null || tiers.isEmpty() || tiers.size() > 10)
      throw ApiException.bad("Biểu giá cần từ 1 đến 10 bậc.");
    List<Tier> valid = new ArrayList<>();
    BigDecimal previous = BigDecimal.ZERO;
    for (int i = 0; i < tiers.size(); i++) {
      Tier tier = tiers.get(i);
      if (tier == null) throw ApiException.bad("Bậc giá không hợp lệ.");
      BigDecimal upper = tier.upperLimit() == null ? null : reading(tier.upperLimit());
      if (i == tiers.size() - 1 && upper != null)
        throw ApiException.bad("Bậc cuối phải không giới hạn.");
      if (i < tiers.size() - 1 && (upper == null || upper.compareTo(previous) <= 0))
        throw ApiException.bad("Giới hạn tích lũy của các bậc phải tăng dần.");
      valid.add(new Tier(upper, money(tier.unitPrice(), false)));
      if (upper != null) previous = upper;
    }
    return valid;
  }

  private List<Tier> decodeTiers(String value) {
    try {
      return json.readValue(value, new TypeReference<List<Tier>>() {});
    } catch (Exception e) {
      throw new IllegalStateException("Invalid stored tariff", e);
    }
  }

  private BigDecimal percent(BigDecimal value) {
    if (value == null
        || value.signum() < 0
        || value.compareTo(new BigDecimal("100")) > 0
        || value.stripTrailingZeros().scale() > 2)
      throw ApiException.bad("Tỷ lệ thuế/phí phải từ 0 đến 100, tối đa 2 chữ số thập phân.");
    return value.setScale(2);
  }

  private BigDecimal reading(BigDecimal value) {
    if (value == null
        || value.signum() < 0
        || value.compareTo(MAX_READING) > 0
        || value.stripTrailingZeros().scale() > 3)
      throw ApiException.bad(
          "Chỉ số phải không âm, tối đa 15 chữ số phần nguyên và 3 chữ số thập phân.");
    return value.setScale(3);
  }

  private BigDecimal money(BigDecimal value, boolean positive) {
    if (value == null
        || (positive ? value.signum() <= 0 : value.signum() < 0)
        || value.compareTo(MAX_MONEY) > 0
        || value.stripTrailingZeros().scale() > 0)
      throw ApiException.bad(
          "Số tiền phải là số nguyên "
              + (positive ? "dương" : "không âm")
              + ", không quá 999.999.999.999 đồng.");
    return value.setScale(0);
  }

  private void utilityType(FeeType type) {
    if (type != FeeType.ELECTRICITY && type != FeeType.WATER)
      throw ApiException.bad("Chỉ hỗ trợ ghi công tơ điện hoặc nước.");
  }

  private YearMonth period(String value) {
    try {
      YearMonth ym = YearMonth.parse(value);
      if (ym.getYear() < 2000 || ym.getYear() > 2200) throw new IllegalArgumentException();
      return ym;
    } catch (Exception e) {
      throw ApiException.bad("Kỳ thu phải có định dạng yyyy-MM và nằm trong năm 2000–2200.");
    }
  }

  private void dueDate(YearMonth ym, LocalDate due) {
    if (due == null || due.isBefore(ym.atDay(1)))
      throw ApiException.bad("Hạn thanh toán không được trước ngày đầu kỳ.");
  }

  private String encode(Object value) {
    try {
      return json.writeValueAsString(value);
    } catch (Exception e) {
      throw new IllegalStateException("Cannot serialize billing snapshot", e);
    }
  }

  private String token(Object value) {
    try {
      return HexFormat.of()
          .formatHex(
              MessageDigest.getInstance("SHA-256")
                  .digest(encode(value).getBytes(StandardCharsets.UTF_8)));
    } catch (Exception e) {
      throw new IllegalStateException("Cannot create preview token", e);
    }
  }

  private boolean sameToken(String first, String second) {
    return first != null
        && second != null
        && MessageDigest.isEqual(
            first.getBytes(StandardCharsets.UTF_8), second.getBytes(StandardCharsets.UTF_8));
  }

  private String clean(String value) {
    return value == null ? "" : value.trim();
  }

  private int compareCodes(String a, String b) {
    try {
      return Long.compare(Long.parseLong(a), Long.parseLong(b));
    } catch (NumberFormatException e) {
      return a.compareToIgnoreCase(b);
    }
  }
}
