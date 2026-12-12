/* Khai báo thực thể JPA và trạng thái cho người dùng, căn hộ, cư dân, lịch sử cư trú, phương tiện, khoản thu, hóa đơn và thanh toán. */
package vn.bluemoon;

import com.fasterxml.jackson.annotation.JsonIgnore;
import jakarta.persistence.*;
import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDate;

public final class Model {
  private Model() {}

  public enum ApartmentStatus {
    OCCUPIED,
    VACANT
  }

  public enum ApartmentType {
    STANDARD,
    PRESIDENTIAL
  }

  public enum Gender {
    MALE,
    FEMALE,
    OTHER
  }

  public enum ResidentStatus {
    PERMANENT,
    TEMPORARY
  }

  public enum EventType {
    MOVE_IN,
    MOVE_OUT
  }

  public enum VehicleType {
    MOTORBIKE,
    CAR
  }

  public enum FeeType {
    SERVICE,
    MANAGEMENT,
    CONTRIBUTION,
    PARKING,
    ELECTRICITY,
    WATER,
    INTERNET
  }

  public enum Calculation {
    AREA,
    FIXED,
    VEHICLE,
    MANUAL,
    METERED,
    SUBSCRIPTION
  }

  public enum InvoiceStatus {
    UNPAID,
    PARTIAL,
    PAID
  }

  public enum PaymentMethod {
    CASH,
    BANK_TRANSFER
  }

  @MappedSuperclass
  public abstract static class BaseEntity {
    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    public Long id;
  }

  @Entity(name = "BmUser")
  @Table(name = "bm_users")
  public static class User extends BaseEntity {
    // 108 Unicode code points may require 216 UTF-16 storage units.
    @Column(nullable = false, unique = true, length = 216)
    public String username;

    @JsonIgnore
    @Column(nullable = false, length = 100)
    public String passwordHash;

    @Column(nullable = false, length = 120)
    public String fullName;

    @Column(nullable = false, length = 160)
    public String email;

    @Column(nullable = false, length = 20)
    public String role;
  }

  @Entity(name = "SessionToken")
  @Table(name = "auth_tokens", indexes = @Index(name = "idx_token_user", columnList = "user_id"))
  public static class SessionToken {
    @Id
    @Column(length = 64)
    public String hash;

    @Column(name = "user_id", nullable = false)
    public Long userId;

    @Column(nullable = false)
    public Instant expiresAt;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "user_id", insertable = false, updatable = false)
    @JsonIgnore
    private User user;
  }

  @Entity(name = "Apartment")
  @Table(name = "apartments")
  public static class Apartment extends BaseEntity {
    @Column(nullable = false, unique = true, length = 30)
    public String code;

    @Column(nullable = false)
    public Integer floor;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 20)
    public ApartmentType apartmentType = ApartmentType.STANDARD;

    @Column(nullable = false, precision = 12, scale = 2)
    public BigDecimal area;

    @Column(nullable = false, length = 120)
    public String ownerName;

    @Column(nullable = false, length = 30)
    public String phone;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 20)
    public ApartmentStatus status;
  }

  @Entity(name = "Resident")
  @Table(
      name = "residents",
      indexes = @Index(name = "idx_resident_apartment", columnList = "apartment_id"))
  public static class Resident extends BaseEntity {
    @Column(name = "apartment_id", nullable = false)
    public Long apartmentId;

    @Column(nullable = false, length = 120)
    public String fullName;

    @Column(nullable = false)
    public LocalDate dateOfBirth;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 10)
    public Gender gender;

    @Column(unique = true, length = 30)
    public String identityNumber;

    @Column(nullable = false, length = 30)
    public String phone;

    @Column(nullable = false, length = 60)
    public String relationship;

    @Column(nullable = false, length = 500)
    public String hometown = "";

    @Column(nullable = false, length = 2)
    public String hometownCountryCode = "";

    @Column(nullable = false, length = 120)
    public String hometownProvince = "";

    @Column(nullable = false, length = 120)
    public String hometownWard = "";

    @Column(nullable = false, length = 200)
    public String hometownDetail = "";

    @Column(nullable = false)
    public boolean active = true;

    @Column(nullable = false)
    public boolean isHouseholder;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 20)
    public ResidentStatus status;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "apartment_id", insertable = false, updatable = false)
    @JsonIgnore
    private Apartment apartment;
  }

  @Entity(name = "ResidencyEvent")
  @Table(
      name = "residency_events",
      indexes = @Index(name = "idx_event_resident", columnList = "resident_id"))
  public static class ResidencyEvent extends BaseEntity {
    @Column(name = "resident_id", nullable = false)
    public Long residentId;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 30)
    public EventType type;

    @Column(nullable = false)
    public LocalDate occurredOn;

    @Column(nullable = false, length = 120)
    public String residentName;

    @Column(name = "apartment_id", nullable = false)
    public Long apartmentId;

    @Column(nullable = false, length = 30)
    public String apartmentCode;

    @Column(nullable = false, length = 500)
    public String reason;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "resident_id", insertable = false, updatable = false)
    @JsonIgnore
    private Resident resident;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "apartment_id", insertable = false, updatable = false)
    @JsonIgnore
    private Apartment apartment;
  }

  @Entity(name = "Vehicle")
  @Table(
      name = "vehicles",
      indexes = @Index(name = "idx_vehicle_apartment", columnList = "apartment_id"))
  public static class Vehicle extends BaseEntity {
    @Column(name = "apartment_id", nullable = false)
    public Long apartmentId;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 20)
    public VehicleType type;

    @Column(nullable = false, unique = true, length = 30)
    public String plate;

    @Column(name = "owner_name", nullable = false, length = 120)
    public String ownerName = "";

    @Column(nullable = false, length = 80)
    public String brand = "";

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "apartment_id", insertable = false, updatable = false)
    @JsonIgnore
    private Apartment apartment;
  }

  @Entity(name = "Fee")
  @Table(name = "fees")
  public static class Fee extends BaseEntity {
    @Column(nullable = false, length = 120)
    public String name;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 25)
    public FeeType type;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 15)
    public Calculation calculation;

    @Column(nullable = false, precision = 19, scale = 0)
    public BigDecimal unitPrice;

    @Column(nullable = false, length = 7)
    public String period;

    @Column(nullable = false)
    public LocalDate dueDate;

    @Column(nullable = false)
    public boolean mandatory;

    @Column(nullable = false, length = 1000)
    public String description;

    @Column(nullable = false)
    public boolean active;

    @JsonIgnore
    @Column(nullable = false, unique = true, length = 200)
    public String businessKey;
  }

  @Entity(name = "Invoice")
  @Table(
      name = "invoices",
      uniqueConstraints =
          @UniqueConstraint(
              name = "uk_invoice_fee_apartment",
              columnNames = {"fee_id", "apartment_id"}),
      indexes = @Index(name = "idx_invoice_apartment", columnList = "apartment_id"))
  public static class Invoice extends BaseEntity {
    @Column(name = "fee_id", nullable = false)
    public Long feeId;

    @Column(name = "apartment_id", nullable = false)
    public Long apartmentId;

    @Column(nullable = false, precision = 19, scale = 0)
    public BigDecimal amount = BigDecimal.ZERO;

    @Column(nullable = false, precision = 19, scale = 0)
    public BigDecimal paidAmount = BigDecimal.ZERO;

    @Column(nullable = false, length = 4000)
    public String billingDetails = "";

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 15)
    public InvoiceStatus status = InvoiceStatus.UNPAID;

    @Version @JsonIgnore public Long version;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "fee_id", insertable = false, updatable = false)
    @JsonIgnore
    private Fee fee;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "apartment_id", insertable = false, updatable = false)
    @JsonIgnore
    private Apartment apartment;
  }

  @Entity(name = "Payment")
  @Table(
      name = "payments",
      indexes = @Index(name = "idx_payment_invoice", columnList = "invoice_id"))
  public static class Payment extends BaseEntity {
    @Column(name = "invoice_id", nullable = false, updatable = false)
    public Long invoiceId;

    @Column(nullable = false, updatable = false, precision = 19, scale = 0)
    public BigDecimal amount;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, updatable = false, length = 20)
    public PaymentMethod method;

    @Column(nullable = false, updatable = false, length = 120)
    public String payerName;

    @Column(nullable = false, updatable = false)
    public Instant paidAt;

    @Column(nullable = false, updatable = false, length = 500)
    public String note;

    @Column(nullable = false, unique = true, updatable = false, length = 45)
    public String receiptNumber;

    @Column(nullable = false, updatable = false, length = 120)
    public String collectorName;

    @Column(nullable = false, updatable = false, length = 36)
    public String collectionId = "";

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "invoice_id", insertable = false, updatable = false)
    @JsonIgnore
    private Invoice invoice;
  }
}
