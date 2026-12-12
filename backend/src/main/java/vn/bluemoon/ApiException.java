/* Biểu diễn lỗi nghiệp vụ cùng mã HTTP để trả thông báo thống nhất cho giao diện. */
package vn.bluemoon;

import org.springframework.http.HttpStatus;

public class ApiException extends RuntimeException {
  public final HttpStatus status;

  public ApiException(HttpStatus status, String message) {
    super(message);
    this.status = status;
  }

  public static ApiException bad(String s) {
    return new ApiException(HttpStatus.BAD_REQUEST, s);
  }

  public static ApiException missing(String s) {
    return new ApiException(HttpStatus.NOT_FOUND, s);
  }

  public static ApiException conflict(String s) {
    return new ApiException(HttpStatus.CONFLICT, s);
  }

  public static ApiException unauthorized() {
    return new ApiException(
        HttpStatus.UNAUTHORIZED, "Phiên đăng nhập không hợp lệ hoặc đã hết hạn.");
  }
}
