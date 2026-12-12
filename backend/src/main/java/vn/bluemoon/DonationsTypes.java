/* Định nghĩa dữ liệu mục quyên góp, khoản quyên góp, hóa đơn căn hộ và kết quả thu tiền gộp. */
package vn.bluemoon;

import jakarta.validation.constraints.*;
import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.List;

public final class DonationsTypes {
  private DonationsTypes() {}

  public record CampaignBody(
      @NotBlank @Size(max = 120) String name,
      @Size(max = 1000) String description,
      Boolean active) {}

  public record DonationBody(
      @NotNull Long campaignId,
      @NotNull Long apartmentId,
      @NotNull BigDecimal amount,
      Model.PaymentMethod method,
      @Size(max = 120) String payerName,
      @Size(max = 500) String note) {}

  public record HouseholdCollectionBody(
      @NotNull Long apartmentId,
      @NotBlank @Pattern(regexp = "\\d{4}-(0[1-9]|1[0-2])") String period,
      @NotNull BigDecimal amount,
      Model.PaymentMethod method,
      @Size(max = 120) String payerName,
      @Size(max = 500) String note) {}

  public record BillItem(
      Long invoiceId,
      Long feeId,
      String name,
      Model.FeeType type,
      BigDecimal amount,
      BigDecimal paidAmount,
      BigDecimal remaining,
      String billingDetails,
      LocalDate dueDate) {}

  public record BillView(
      String billNumber,
      Long apartmentId,
      String apartmentCode,
      String period,
      LocalDate dueDate,
      BigDecimal amount,
      BigDecimal paidAmount,
      BigDecimal remaining,
      Model.InvoiceStatus status,
      List<BillItem> items) {}

  public record HouseholdCollection(
      BillView bill, List<Model.Payment> payments, String collectionId) {}
}
