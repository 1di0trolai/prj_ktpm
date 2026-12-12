/* Gộp các khoản bắt buộc theo căn hộ và kỳ, phân bổ tiền thu vào từng đầu mục; quản lý mục và phiếu quyên góp riêng. */
package vn.bluemoon;

import static vn.bluemoon.DonationsModel.*;
import static vn.bluemoon.DonationsTypes.*;
import static vn.bluemoon.Model.*;

import jakarta.persistence.EntityManager;
import jakarta.persistence.LockModeType;
import java.math.BigDecimal;
import java.time.Instant;
import java.time.YearMonth;
import java.time.ZoneId;
import java.time.format.DateTimeFormatter;
import java.util.*;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
@Transactional
public class BillingCollectionsService {
  private static final BigDecimal MAX_MONEY = new BigDecimal("999999999999");
  private final EntityManager em;
  private final BusinessService business;

  public BillingCollectionsService(EntityManager em, BusinessService business) {
    this.em = em;
    this.business = business;
  }

  @Transactional(readOnly = true)
  public List<BillView> bills(String period) {
    if (period != null) period(period);
    // Load roots before invoices so lazy associations cannot leave public-field proxies in the
    // persistence context (the entity model intentionally serializes scalar snapshot fields).
    List<Apartment> sortedApartments = business.apartments();
    var feeQuery =
        em.createQuery(
                "select f from Fee f where f.mandatory = true and f.type not in (:excluded)"
                    + (period == null ? "" : " and f.period = :period")
                    + " order by f.period desc,f.id",
                Fee.class)
            .setParameter("excluded", List.of(FeeType.INTERNET, FeeType.CONTRIBUTION));
    if (period != null) feeQuery.setParameter("period", period);
    List<Fee> fees = feeQuery.getResultList();
    Map<Long, Fee> byId = new HashMap<>();
    fees.forEach(f -> byId.put(f.id, f));
    if (byId.isEmpty()) return List.of();
    List<Invoice> invoices =
        em.createQuery(
                "select i from Invoice i where i.feeId in :fees order by i.id", Invoice.class)
            .setParameter("fees", byId.keySet())
            .getResultList();
    Map<String, List<Invoice>> groups = new LinkedHashMap<>();
    for (Invoice i : invoices)
      groups.computeIfAbsent(byId.get(i.feeId).period + "|" + i.apartmentId, k -> new ArrayList<>())
          .add(i);
    Map<Long, Apartment> apartments = new HashMap<>();
    sortedApartments.forEach(a -> apartments.put(a.id, a));
    List<BillView> result = new ArrayList<>();
    for (List<Invoice> group : groups.values()) {
      Invoice first = group.getFirst();
      result.add(view(apartments.get(first.apartmentId), byId.get(first.feeId).period, group, byId));
    }
    Map<Long, Integer> apartmentOrder = new HashMap<>();
    int index = 0;
    for (Apartment a : sortedApartments) apartmentOrder.put(a.id, index++);
    result.sort(
        Comparator.comparing(BillView::period)
            .reversed()
            .thenComparingInt(b -> apartmentOrder.getOrDefault(b.apartmentId(), Integer.MAX_VALUE)));
    return result;
  }

  public HouseholdCollection collect(long collectorId, HouseholdCollectionBody body) {
    period(body.period());
    BigDecimal requested = money(body.amount());
    Apartment apartment = required(Apartment.class, body.apartmentId(), "căn hộ");
    // Match the existing single-line collection/edit order: all parent fees, then their invoices.
    // Lock parents in ascending ID order before any child to serialize concurrent group receipts
    // and avoid a fee edit/delete or Internet collection introducing a reverse lock order.
    List<Long> feeIds =
        em.createQuery(
                "select f.id from Fee f where f.period = :period and f.mandatory = true"
                    + " and f.type not in (:excluded) order by f.id",
                Long.class)
            .setParameter("period", body.period())
            .setParameter("excluded", List.of(FeeType.INTERNET, FeeType.CONTRIBUTION))
            .getResultList();
    Map<Long, Fee> fees = new LinkedHashMap<>();
    for (Long id : feeIds) {
      Fee fee = em.find(Fee.class, id, LockModeType.PESSIMISTIC_WRITE);
      if (fee == null) continue;
      em.refresh(fee, LockModeType.PESSIMISTIC_WRITE);
      if (fee.period.equals(body.period())
          && fee.mandatory
          && fee.type != FeeType.INTERNET
          && fee.type != FeeType.CONTRIBUTION) fees.put(id, fee);
    }
    if (fees.isEmpty()) throw ApiException.missing("Không tìm thấy hóa đơn căn hộ trong kỳ.");
    List<Invoice> invoices =
        em.createQuery(
                "select i from Invoice i where i.apartmentId = :apartment and i.feeId in :fees"
                    + " order by i.id",
                Invoice.class)
            .setParameter("apartment", apartment.id)
            .setParameter("fees", fees.keySet())
            .setLockMode(LockModeType.PESSIMISTIC_WRITE)
            .getResultList();
    if (invoices.isEmpty()) throw ApiException.missing("Không tìm thấy hóa đơn căn hộ trong kỳ.");
    for (Invoice i : invoices) em.refresh(i, LockModeType.PESSIMISTIC_WRITE);
    BillView before = view(apartment, body.period(), invoices, fees);
    if (requested.compareTo(before.remaining()) > 0)
      throw ApiException.bad("Số tiền thanh toán vượt quá số tiền còn phải thu của hóa đơn.");
    String collectionId = UUID.randomUUID().toString();
    Instant paidAt = Instant.now();
    String payer = clean(body.payerName());
    if (payer.isEmpty()) payer = apartment.ownerName;
    List<Payment> payments = new ArrayList<>();
    // Phân bổ theo ID hóa đơn trong cùng transaction; lỗi một đầu mục hoàn tác cả lần thu.
    BigDecimal left = requested;
    for (Invoice i : invoices) {
      BigDecimal outstanding = i.amount.subtract(i.paidAmount).max(BigDecimal.ZERO);
      BigDecimal allocated = outstanding.min(left);
      if (allocated.signum() == 0) continue;
      payments.add(
          business.collect(
              collectorId,
              new ApiTypes.PaymentBody(
                  i.id,
                  allocated,
                  body.method() == null ? PaymentMethod.CASH : body.method(),
                  payer,
                  body.note()),
              collectionId,
              paidAt));
      left = left.subtract(allocated);
      if (left.signum() == 0) break;
    }
    em.flush();
    return new HouseholdCollection(view(apartment, body.period(), invoices, fees), payments, collectionId);
  }

  private BillView view(
      Apartment apartment, String period, List<Invoice> invoices, Map<Long, Fee> fees) {
    List<BillItem> items =
        invoices.stream()
            .map(
                i -> {
                  Fee fee = fees.get(i.feeId);
                  return new BillItem(
                      i.id,
                      fee.id,
                      fee.name,
                      fee.type,
                      i.amount,
                      i.paidAmount,
                      i.amount.subtract(i.paidAmount).max(BigDecimal.ZERO),
                      i.billingDetails,
                      fee.dueDate);
                })
            .toList();
    BigDecimal amount = items.stream().map(BillItem::amount).reduce(BigDecimal.ZERO, BigDecimal::add);
    BigDecimal paid = items.stream().map(BillItem::paidAmount).reduce(BigDecimal.ZERO, BigDecimal::add);
    BigDecimal remaining =
        items.stream().map(BillItem::remaining).reduce(BigDecimal.ZERO, BigDecimal::add);
    return new BillView(
        "HD-" + period.replace("-", "") + "-" + apartment.id,
        apartment.id,
        apartment.code,
        period,
        items.stream().map(BillItem::dueDate).min(Comparator.naturalOrder()).orElse(null),
        amount,
        paid,
        remaining,
        remaining.signum() == 0
            ? InvoiceStatus.PAID
            : paid.signum() > 0 ? InvoiceStatus.PARTIAL : InvoiceStatus.UNPAID,
        items);
  }

  @Transactional(readOnly = true)
  public List<DonationCampaign> campaigns() {
    return em.createQuery(
            "select c from DonationCampaign c order by c.createdAt desc,c.id desc",
            DonationCampaign.class)
        .getResultList();
  }

  public DonationCampaign saveCampaign(Long id, CampaignBody body) {
    DonationCampaign campaign =
        id == null ? new DonationCampaign() : required(DonationCampaign.class, id, "mục quyên góp");
    if (id != null) em.refresh(campaign, LockModeType.PESSIMISTIC_WRITE);
    campaign.name = clean(body.name());
    if (campaign.name.isEmpty()) throw ApiException.bad("Vui lòng nhập tên mục quyên góp.");
    campaign.description = clean(body.description());
    campaign.active = body.active() == null ? campaign.active : body.active();
    if (id == null) {
      campaign.createdAt = Instant.now();
      em.persist(campaign);
    }
    em.flush();
    return campaign;
  }

  @Transactional(readOnly = true)
  public List<Donation> donations(Long campaignId) {
    var query =
        em.createQuery(
            "select d from Donation d"
                + (campaignId == null ? "" : " where d.campaignId = :campaign")
                + " order by d.paidAt desc,d.id desc",
            Donation.class);
    if (campaignId != null) query.setParameter("campaign", campaignId);
    return query.getResultList();
  }

  public Donation donate(long collectorId, DonationBody body) {
    BigDecimal amount = money(body.amount());
    DonationCampaign campaign = em.find(DonationCampaign.class, body.campaignId(), LockModeType.PESSIMISTIC_WRITE);
    if (campaign == null) throw ApiException.missing("Không tìm thấy mục quyên góp.");
    em.refresh(campaign, LockModeType.PESSIMISTIC_WRITE);
    if (!campaign.active) throw ApiException.conflict("Mục quyên góp này đã kết thúc nhận đóng góp.");
    Apartment apartment = required(Apartment.class, body.apartmentId(), "căn hộ");
    User collector = required(User.class, collectorId, "người thu");
    Donation d = new Donation();
    d.campaignId = campaign.id;
    d.apartmentId = apartment.id;
    d.amount = amount;
    d.method = body.method() == null ? PaymentMethod.CASH : body.method();
    d.payerName = clean(body.payerName());
    if (d.payerName.isEmpty()) d.payerName = apartment.ownerName;
    d.paidAt = Instant.now();
    d.note = clean(body.note());
    d.collectorName = collector.fullName;
    d.receiptNumber =
        "QG-"
            + d.paidAt.atZone(ZoneId.of("Asia/Ho_Chi_Minh")).format(DateTimeFormatter.ofPattern("yyyyMMdd"))
            + "-"
            + UUID.randomUUID().toString().replace("-", "").substring(0, 16).toUpperCase(Locale.ROOT);
    em.persist(d);
    em.flush();
    return d;
  }

  private void period(String value) {
    try {
      int year = YearMonth.parse(value).getYear();
      if (year < 2000 || year > 2200) throw new IllegalArgumentException();
    } catch (RuntimeException e) {
      throw ApiException.bad("Kỳ thu phải có định dạng yyyy-MM và nằm trong năm 2000–2200.");
    }
  }

  private BigDecimal money(BigDecimal value) {
    if (value == null || value.signum() <= 0 || value.stripTrailingZeros().scale() > 0 || value.compareTo(MAX_MONEY) > 0)
      throw ApiException.bad("Số tiền phải là số nguyên dương, không quá 999.999.999.999 đồng.");
    return value.setScale(0);
  }

  private <T> T required(Class<T> type, long id, String label) {
    T entity = em.find(type, id);
    if (entity == null) throw ApiException.missing("Không tìm thấy " + label + ".");
    return entity;
  }

  private String clean(String value) {
    return value == null ? "" : value.trim();
  }
}
