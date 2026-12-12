/* Khai báo thực thể mục quyên góp và từng khoản quyên góp, độc lập với hóa đơn bắt buộc. */
package vn.bluemoon;

import com.fasterxml.jackson.annotation.JsonIgnore;
import jakarta.persistence.*;
import java.math.BigDecimal;
import java.time.Instant;

public final class DonationsModel {
  private DonationsModel() {}

  @Entity(name = "DonationCampaign")
  @Table(name = "donation_campaigns")
  public static class DonationCampaign extends Model.BaseEntity {
    @Column(nullable = false, length = 120)
    public String name;

    @Column(nullable = false, length = 1000)
    public String description = "";

    @Column(nullable = false)
    public boolean active = true;

    @Column(nullable = false, updatable = false)
    public Instant createdAt;
  }

  @Entity(name = "Donation")
  @Table(
      name = "donations",
      indexes = {
        @Index(name = "idx_donation_campaign", columnList = "campaign_id"),
        @Index(name = "idx_donation_apartment", columnList = "apartment_id")
      })
  public static class Donation extends Model.BaseEntity {
    @Column(name = "campaign_id", nullable = false, updatable = false)
    public Long campaignId;

    @Column(name = "apartment_id", nullable = false, updatable = false)
    public Long apartmentId;

    @Column(nullable = false, updatable = false, precision = 19, scale = 0)
    public BigDecimal amount;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, updatable = false, length = 20)
    public Model.PaymentMethod method;

    @Column(nullable = false, updatable = false, length = 120)
    public String payerName;

    @Column(nullable = false, updatable = false)
    public Instant paidAt;

    @Column(nullable = false, updatable = false, length = 500)
    public String note = "";

    @Column(nullable = false, updatable = false, unique = true, length = 45)
    public String receiptNumber;

    @Column(nullable = false, updatable = false, length = 120)
    public String collectorName;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "campaign_id", insertable = false, updatable = false)
    @JsonIgnore
    private DonationCampaign campaign;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "apartment_id", insertable = false, updatable = false)
    @JsonIgnore
    private Model.Apartment apartment;
  }
}
