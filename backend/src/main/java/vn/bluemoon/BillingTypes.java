/* Định nghĩa dữ liệu cấu hình, ghi chỉ số, xem trước và phát hành hóa đơn điện/nước/internet. */
package vn.bluemoon;

import static vn.bluemoon.BillingModel.*;
import static vn.bluemoon.Model.*;

import jakarta.validation.Valid;
import jakarta.validation.constraints.*;
import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.List;

public final class BillingTypes {
  private BillingTypes() {}

  public record Setup(
      List<UtilityTariff> tariffs,
      List<UtilityMeter> meters,
      List<InternetPlan> internetPlans,
      List<InternetSubscription> internetSubscriptions) {}

  public record Tier(BigDecimal upperLimit, @NotNull BigDecimal unitPrice) {}

  public record TariffBody(
      @NotNull FeeType type,
      @NotBlank @Size(max = 120) String name,
      @NotNull LocalDate effectiveFrom,
      @NotEmpty @Size(max = 10) List<@Valid Tier> tiers,
      @NotNull BigDecimal vatPercent,
      @NotNull BigDecimal otherFeePercent) {}

  public record MeterBody(
      @NotNull Long apartmentId,
      @NotNull FeeType type,
      @NotBlank @Size(max = 60) String serial,
      @NotNull BigDecimal initialReading,
      @NotNull LocalDate installedOn) {}

  public record MeterRetirementBody(@NotNull LocalDate retiredOn) {}

  public record BatchBody(
      @NotNull FeeType type,
      @NotBlank @Pattern(regexp = "\\d{4}-(0[1-9]|1[0-2])") String period,
      @NotNull Long tariffId,
      @NotNull LocalDate dueDate) {}

  public record BatchSettingsBody(@NotNull Long tariffId, @NotNull LocalDate dueDate) {}

  public record ReadingInput(@NotNull Long meterId, BigDecimal currentValue) {}

  public record ReadingsBody(@NotNull @Size(max = 2000) List<@Valid ReadingInput> readings) {}

  public record PublishBody(@NotBlank String previewToken, boolean acknowledgeWarnings) {}

  public record ReadingView(
      Long id,
      Long meterId,
      Long apartmentId,
      String apartmentCode,
      String serial,
      BigDecimal previousValue,
      BigDecimal currentValue,
      BigDecimal usage,
      BigDecimal previousUsage,
      BigDecimal amount,
      String warning,
      BigDecimal apartmentTotal) {}

  public record BatchView(
      UtilityBatch batch,
      UtilityTariff tariff,
      List<ReadingView> readings,
      BigDecimal total,
      long missingCount,
      List<String> warnings,
      String previewToken,
      boolean canPublish) {}

  public record PlanBody(
      @NotBlank @Size(max = 120) String name,
      @NotBlank @Size(max = 80) String provider,
      @NotNull Integer termMonths,
      BigDecimal monthlyPrice,
      @Size(max = 500) String description,
      Boolean active,
      BigDecimal cyclePrice) {
    public PlanBody(String name, String provider, Integer termMonths, BigDecimal monthlyPrice,
        String description, Boolean active) {
      this(name, provider, termMonths, monthlyPrice, description, active, null);
    }
  }

  public record SubscriptionBody(
      @NotNull Long apartmentId,
      @NotNull Long planId,
      @NotNull LocalDate startDate,
      LocalDate endDate) {}

  public record SubscriptionEndBody(LocalDate endDate) {}

  public record InternetRow(
      Long apartmentId,
      String apartmentCode,
      String planNames,
      String providers,
      int cycles,
      int days,
      BigDecimal amount,
      BigDecimal issuedAmount,
      BigDecimal pendingAmount) {}

  public record InternetPreview(
      String period,
      LocalDate dueDate,
      List<InternetRow> rows,
      BigDecimal total,
      BigDecimal issuedTotal,
      BigDecimal pendingTotal,
      String previewToken,
      boolean published,
      Long feeId) {}

  public record InternetPublishBody(
      @NotBlank @Pattern(regexp = "\\d{4}-(0[1-9]|1[0-2])") String period,
      @NotNull LocalDate dueDate,
      @NotBlank String previewToken) {}
}
