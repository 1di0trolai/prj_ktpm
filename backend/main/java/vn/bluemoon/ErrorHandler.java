/* Chuyển lỗi kiểm tra dữ liệu, nghiệp vụ, đồng thời và hệ thống thành phản hồi JSON thống nhất. */
package vn.bluemoon;

import java.util.Map;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.dao.ConcurrencyFailureException;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.http.ResponseEntity;
import org.springframework.http.converter.HttpMessageNotReadableException;
import org.springframework.web.HttpRequestMethodNotSupportedException;
import org.springframework.web.bind.MethodArgumentNotValidException;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.RestControllerAdvice;
import org.springframework.web.method.annotation.MethodArgumentTypeMismatchException;
import org.springframework.web.servlet.resource.NoResourceFoundException;

@RestControllerAdvice
public class ErrorHandler {
  private static final Logger log = LoggerFactory.getLogger(ErrorHandler.class);

  @ExceptionHandler(NoResourceFoundException.class)
  public ResponseEntity<Map<String, String>> notFound(NoResourceFoundException e) {
    return ResponseEntity.status(404).body(Map.of("message", "Không tìm thấy tài nguyên."));
  }

  @ExceptionHandler(HttpRequestMethodNotSupportedException.class)
  public ResponseEntity<Map<String, String>> method(HttpRequestMethodNotSupportedException e) {
    return ResponseEntity.status(405)
        .body(Map.of("message", "Phương thức HTTP không được hỗ trợ."));
  }

  @ExceptionHandler(ApiException.class)
  public ResponseEntity<Map<String, String>> api(ApiException e) {
    return ResponseEntity.status(e.status).body(Map.of("message", e.getMessage()));
  }

  @ExceptionHandler(MethodArgumentNotValidException.class)
  public ResponseEntity<Map<String, String>> validation(MethodArgumentNotValidException e) {
    String message =
        e.getBindingResult().getFieldErrors().stream()
            .map(
                error -> {
                  String s = error.getDefaultMessage();
                  return s != null && !s.startsWith("must") && !s.startsWith("size")
                      ? s
                      : "Trường " + error.getField() + " không hợp lệ.";
                })
            .findFirst()
            .orElse("Dữ liệu không hợp lệ.");
    return ResponseEntity.badRequest().body(Map.of("message", message));
  }

  @ExceptionHandler({
    HttpMessageNotReadableException.class,
    MethodArgumentTypeMismatchException.class
  })
  public ResponseEntity<Map<String, String>> malformed(Exception e) {
    return ResponseEntity.badRequest()
        .body(Map.of("message", "Dữ liệu gửi lên không đúng định dạng."));
  }

  @ExceptionHandler(DataIntegrityViolationException.class)
  public ResponseEntity<Map<String, String>> integrity(DataIntegrityViolationException e) {
    return ResponseEntity.status(409)
        .body(
            Map.of(
                "message",
                "Dữ liệu trùng lặp hoặc đang được sử dụng. Vui lòng tải lại và kiểm tra."));
  }

  @ExceptionHandler(ConcurrencyFailureException.class)
  public ResponseEntity<Map<String, String>> concurrency(ConcurrencyFailureException e) {
    return ResponseEntity.status(409)
        .body(Map.of("message", "Dữ liệu vừa được cập nhật bởi người khác. Vui lòng tải lại."));
  }

  @ExceptionHandler(Exception.class)
  public ResponseEntity<Map<String, String>> unexpected(Exception e) {
    log.error("Unhandled API error", e);
    return ResponseEntity.internalServerError()
        .body(Map.of("message", "Có lỗi hệ thống. Vui lòng thử lại."));
  }
}
