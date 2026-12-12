/* Định nghĩa dữ liệu yêu cầu và phản hồi của API chính, kèm các ràng buộc kiểm tra đầu vào. */
package vn.bluemoon;

import static vn.bluemoon.Model.*;

import jakarta.validation.constraints.*;
import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.List;

public final class ApiTypes {
  private ApiTypes() {}

  public static final String USERNAME_PATTERN = "(?U)[^\\s\\uFEFF]{3,108}";
  public static final String USERNAME_FORMAT =
      "Tên đăng nhập phải có từ 3 đến 108 ký tự và không chứa khoảng trắng, kể cả ở đầu hoặc cuối."
          + " Chấp nhận chữ có dấu, số, email và ký tự đặc biệt.";

  public record UserView(Long id, String username, String fullName, String email, String role) {}

  public record Session(long userId, String tokenHash) {}

  public record AuthResponse(String token, UserView user) {}

  public record LoginBody(
      @NotNull(message = USERNAME_FORMAT)
          @Pattern(regexp = USERNAME_PATTERN, message = USERNAME_FORMAT)
          String username,
      @NotBlank @Size(max = 100) String password) {}

  public record RegisterBody(
      @NotNull(message = USERNAME_FORMAT)
          @Pattern(regexp = USERNAME_PATTERN, message = USERNAME_FORMAT)
          String username,
      @NotBlank @Size(min = 8, max = 72, message = "Mật khẩu phải có từ 8 đến 72 ký tự.")
          String password,
      @NotBlank @Size(max = 120) String fullName,
      @NotBlank @Email(message = "Email không hợp lệ.") @Size(max = 160) String email,
      @NotBlank(message = "Vui lòng nhập mã đăng ký.") @Size(max = 200) String registrationCode) {}

  public record ProfileBody(
      @NotBlank @Size(max = 120) String fullName,
      @NotBlank @Email(message = "Email không hợp lệ.") @Size(max = 160) String email) {}

  public record PasswordBody(
      @NotBlank @Size(max = 100) String currentPassword,
      @NotBlank @Size(min = 8, max = 72, message = "Mật khẩu mới phải có từ 8 đến 72 ký tự.")
          String newPassword) {}

  public record ApartmentUpdateBody(
      @NotBlank @Size(max = 120) String ownerName,
      @NotNull @Size(max = 30) String phone,
      @NotNull ApartmentStatus status) {}

  public record ResidentBody(
      @NotNull Long apartmentId,
      @NotBlank @Size(max = 120) String fullName,
      @NotNull @PastOrPresent(message = "Ngày sinh không được ở tương lai.") LocalDate dateOfBirth,
      @NotNull Gender gender,
      @Size(max = 30) String identityNumber,
      @Size(max = 30) String phone,
      @NotBlank @Size(max = 60) String relationship,
      @NotNull ResidentStatus status,
      @Size(max = 500) String hometown,
      @Pattern(regexp = "|[A-Z]{2}") String hometownCountryCode,
      @Size(max = 120) String hometownProvince,
      @Size(max = 120) String hometownWard,
      @Size(max = 200) String hometownDetail,
      Boolean isHouseholder,
      @Size(max = 500) String reason) {}

  public record ResidentDepartureBody(@Size(max = 500) String reason) {}

  public record VehicleBody(
      @NotNull Long apartmentId,
      @NotNull VehicleType type,
      @NotBlank @Size(max = 30) String plate,
      @Size(max = 120) String ownerName,
      @Size(max = 80) String brand) {}

  public record FeeBody(
      @NotBlank @Size(max = 120) String name,
      @NotNull FeeType type,
      @NotNull Calculation calculation,
      @NotNull BigDecimal unitPrice,
      @NotBlank
          @Pattern(regexp = "\\d{4}-(0[1-9]|1[0-2])", message = "Kỳ thu phải có định dạng yyyy-MM.")
          String period,
      @NotNull LocalDate dueDate,
      Boolean mandatory,
      @Size(max = 1000) String description,
      Boolean active) {}

  public record InvoiceAmountBody(@NotNull BigDecimal amount) {}

  public record PaymentBody(
      @NotNull Long invoiceId,
      @NotNull BigDecimal amount,
      @NotNull PaymentMethod method,
      @NotBlank @Size(max = 120) String payerName,
      @Size(max = 500) String note) {}

  public record Bootstrap(
      UserView user,
      List<Apartment> apartments,
      List<Resident> residents,
      List<ResidencyEvent> residencyEvents,
      List<Vehicle> vehicles,
      List<Fee> fees,
      List<Invoice> invoices,
      List<Payment> payments,
      List<DonationsModel.DonationCampaign> campaigns,
      List<DonationsModel.Donation> donations) {}
}
