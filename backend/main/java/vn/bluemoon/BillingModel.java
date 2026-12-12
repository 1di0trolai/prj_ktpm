/* Khai báo dữ liệu vận hành điện, nước và internet; hóa đơn đã phát hành giữ bản chốt cách tính độc lập. */
package vn.bluemoon;

import static vn.bluemoon.Model.*;

import com.fasterxml.jackson.annotation.JsonIgnore;
import jakarta.persistence.*;
import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDate;

/** Operational billing inputs. Issued invoices retain independent immutable snapshots. */
public final class BillingModel {
  private BillingModel() {}

  public enum BatchStatus {
    DRAFT,
    PUBLISHED
  }

  @Entity(name = "UtilityTariff")
  @Table(name = "utility_tariffs")
  public static class UtilityTariff extends BaseEntity {
    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 25)
    public FeeType type;

    @Column(nullable = false, length = 120)
    public String name;

    @Column(nullable = false)
    public LocalDate effectiveFrom;

    @Column(nullable = false, length = 4000)
    public String tiersJson;

    @Column(nullable = false, precision = 5, scale = 2)
    public BigDecimal vatPercent;

    @Column(nullable = false, precision = 5, scale = 2)
    public BigDecimal otherFeePercent;
  }

  @Entity(name = "UtilityMeter")
  @Table(
      name = "utility_meters",
      indexes = @Index(name = "idx_meter_apartment", columnList = "apartment_id"))
  public static class UtilityMeter extends BaseEntity {
    @Column(name = "apartment_id", nullable = false)
    public Long apartmentId;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 25)
    public FeeType type;

    @Column(nullable = false, unique = true, length = 60)
    public String serial;

    @Column(nullable = false, precision = 18, scale = 3)
    public BigDecimal initialReading;

    @Column(nullable = false)
    public LocalDate installedOn;

    public LocalDate retiredOn;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "apartment_id", insertable = false, updatable = false)
    @JsonIgnore
    private Apartment apartment;
  }

  @Entity(name = "UtilityBatch")
  @Table(
      name = "utility_batches",
      uniqueConstraints =
          @UniqueConstraint(
              name = "uk_utility_batch_type_period",
              columnNames = {"type", "period"}))
  public static class UtilityBatch extends BaseEntity {
    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 25)
    public FeeType type;

    @Column(nullable = false, length = 7)
    public String period;

    @Column(name = "tariff_id", nullable = false)
    public Long tariffId;

    @Column(nullable = false)
    public LocalDate dueDate;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 15)
    public BatchStatus status = BatchStatus.DRAFT;

    @Column(name = "fee_id")
    public Long feeId;

    @Column(name = "created_by", nullable = false)
    public Long createdBy;

    @Column(nullable = false)
    public Instant createdAt;

    public Instant publishedAt;
    @Version @JsonIgnore public Long version;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "tariff_id", insertable = false, updatable = false)
    @JsonIgnore
    private UtilityTariff tariff;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "fee_id", insertable = false, updatable = false)
    @JsonIgnore
    private Fee fee;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "created_by", insertable = false, updatable = false)
    @JsonIgnore
    private User creator;
  }

  @Entity(name = "UtilityReading")
  @Table(
      name = "utility_readings",
      uniqueConstraints =
          @UniqueConstraint(
              name = "uk_reading_batch_meter",
              columnNames = {"batch_id", "meter_id"}))
  public static class UtilityReading extends BaseEntity {
    @Column(name = "batch_id", nullable = false)
    public Long batchId;

    @Column(name = "meter_id", nullable = false)
    public Long meterId;

    @Column(nullable = false, precision = 18, scale = 3)
    public BigDecimal previousValue;

    @Column(precision = 18, scale = 3)
    public BigDecimal currentValue;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "batch_id", insertable = false, updatable = false)
    @JsonIgnore
    private UtilityBatch batch;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "meter_id", insertable = false, updatable = false)
    @JsonIgnore
    private UtilityMeter meter;
  }

  @Entity(name = "InternetPlan")
  @Table(name = "internet_plans")
  public static class InternetPlan extends BaseEntity {
    @Column(nullable = false, length = 120)
    public String name;

    @Column(nullable = false, length = 80)
    public String provider;

    @Column(nullable = false)
    public int termMonths = 1;

    @Column(precision = 19, scale = 0)
    public BigDecimal monthlyPrice;

    @Column(precision = 19, scale = 0)
    public BigDecimal cyclePrice;

    @Column(nullable = false, length = 500)
    public String description = "";

    @Column(nullable = false)
    public boolean active = true;
  }

  @Entity(name = "InternetSubscription")
  @Table(
      name = "internet_subscriptions",
      indexes = @Index(name = "idx_subscription_apartment", columnList = "apartment_id"))
  public static class InternetSubscription extends BaseEntity {
    @Column(name = "apartment_id", nullable = false)
    public Long apartmentId;

    @Column(name = "plan_id", nullable = false)
    public Long planId;

    @Column(nullable = false, length = 120)
    public String planName;

    @Column(nullable = false, length = 80)
    public String provider;

    @Column(nullable = false)
    public int termMonths;

    @Column(precision = 19, scale = 0)
    public BigDecimal monthlyPrice;

    @Column(precision = 19, scale = 0)
    public BigDecimal cyclePrice;

    @Column(nullable = false)
    public LocalDate startDate;

    public LocalDate endDate;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "apartment_id", insertable = false, updatable = false)
    @JsonIgnore
    private Apartment apartment;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "plan_id", insertable = false, updatable = false)
    @JsonIgnore
    private InternetPlan plan;
  }
}
