/* Xử lý đăng nhập, đăng ký, cập nhật hồ sơ, đổi mật khẩu và vòng đời phiên đăng nhập. */
package vn.bluemoon;

import static vn.bluemoon.ApiTypes.*;
import static vn.bluemoon.Model.*;

import jakarta.persistence.EntityManager;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.security.SecureRandom;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.Base64;
import java.util.HexFormat;
import java.util.Locale;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
@Transactional
public class AuthService {
  private static final SecureRandom RANDOM = new SecureRandom();
  private final EntityManager em;
  private final PasswordEncoder passwords;
  private final String registrationCode;
  private final long tokenHours;

  public AuthService(
      EntityManager em,
      PasswordEncoder passwords,
      @Value("${app.registration-code:}") String registrationCode,
      @Value("${app.token-hours:8}") long tokenHours) {
    this.em = em;
    this.passwords = passwords;
    this.registrationCode = registrationCode;
    this.tokenHours = tokenHours;
  }

  public AuthResponse login(LoginBody body) {
    User user =
        em.createQuery("select u from BmUser u where lower(u.username) = lower(:name)", User.class)
            .setParameter("name", body.username())
            .getResultStream()
            .findFirst()
            .orElse(null);
    if (user == null
        || body.password().getBytes(StandardCharsets.UTF_8).length > 72
        || !passwords.matches(body.password(), user.passwordHash))
      throw new ApiException(HttpStatus.UNAUTHORIZED, "Tên đăng nhập hoặc mật khẩu không đúng.");
    return issue(user);
  }

  public AuthResponse register(RegisterBody body) {
    if (registrationCode.isBlank())
      throw new ApiException(
          HttpStatus.FORBIDDEN, "Đăng ký đang tắt. Vui lòng liên hệ quản trị viên.");
    if (!MessageDigest.isEqual(
        registrationCode.getBytes(StandardCharsets.UTF_8),
        body.registrationCode().getBytes(StandardCharsets.UTF_8)))
      throw new ApiException(HttpStatus.FORBIDDEN, "Mã đăng ký không đúng.");
    validatePassword(body.password());
    String username = body.username();
    if (em.createQuery(
                "select count(u) from BmUser u where lower(u.username) = lower(:name)", Long.class)
            .setParameter("name", username)
            .getSingleResult()
        > 0) throw ApiException.conflict("Tên đăng nhập đã tồn tại.");
    User user = new User();
    user.username = username;
    user.passwordHash = passwords.encode(body.password());
    user.fullName = body.fullName().trim();
    user.email = body.email().trim().toLowerCase(Locale.ROOT);
    user.role = "MANAGER";
    em.persist(user);
    em.flush();
    return issue(user);
  }

  /** Database chỉ lưu mã băm SHA-256; token gốc chỉ được trả khi cấp phiên. */
  @Transactional(readOnly = true)
  public Session resolve(String rawToken) {
    if (rawToken == null || rawToken.isBlank() || rawToken.length() > 200)
      throw ApiException.unauthorized();
    String hash = hash(rawToken);
    SessionToken token = em.find(SessionToken.class, hash);
    if (token == null
        || !token.expiresAt.isAfter(Instant.now())
        || em.find(User.class, token.userId) == null) throw ApiException.unauthorized();
    return new Session(token.userId, hash);
  }

  @Transactional(readOnly = true)
  public UserView user(long id) {
    return view(required(id));
  }

  public UserView profile(long id, ProfileBody body) {
    User user = required(id);
    user.fullName = body.fullName().trim();
    user.email = body.email().trim().toLowerCase(Locale.ROOT);
    return view(user);
  }

  /** Đổi mật khẩu sẽ thu hồi các phiên khác, giữ phiên đang thực hiện thao tác. */
  public void changePassword(Session session, PasswordBody body) {
    User user = required(session.userId());
    if (body.currentPassword().getBytes(StandardCharsets.UTF_8).length > 72
        || !passwords.matches(body.currentPassword(), user.passwordHash))
      throw ApiException.bad("Mật khẩu hiện tại không đúng.");
    validatePassword(body.newPassword());
    user.passwordHash = passwords.encode(body.newPassword());
    em.createQuery("delete from SessionToken t where t.userId = :id and t.hash <> :hash")
        .setParameter("id", user.id)
        .setParameter("hash", session.tokenHash())
        .executeUpdate();
  }

  public void logout(Session session) {
    SessionToken token = em.find(SessionToken.class, session.tokenHash());
    if (token != null) em.remove(token);
  }

  private User required(long id) {
    User user = em.find(User.class, id);
    if (user == null) throw ApiException.unauthorized();
    return user;
  }

  private AuthResponse issue(User user) {
    byte[] bytes = new byte[32];
    RANDOM.nextBytes(bytes);
    String raw = Base64.getUrlEncoder().withoutPadding().encodeToString(bytes);
    SessionToken token = new SessionToken();
    token.hash = hash(raw);
    token.userId = user.id;
    token.expiresAt = Instant.now().plus(Math.max(1, tokenHours), ChronoUnit.HOURS);
    em.persist(token);
    return new AuthResponse(raw, view(user));
  }

  static UserView view(User user) {
    return new UserView(user.id, user.username, user.fullName, user.email, user.role);
  }

  private static String hash(String value) {
    try {
      return HexFormat.of()
          .formatHex(
              MessageDigest.getInstance("SHA-256").digest(value.getBytes(StandardCharsets.UTF_8)));
    } catch (NoSuchAlgorithmException e) {
      throw new IllegalStateException(e);
    }
  }

  // BCrypt giới hạn 72 byte UTF-8, vì vậy phải kiểm tra cả độ dài byte và ký tự.
  private static void validatePassword(String value) {
    if (value == null || value.length() < 8 || value.getBytes(StandardCharsets.UTF_8).length > 72)
      throw ApiException.bad("Mật khẩu phải có ít nhất 8 ký tự và không quá 72 byte UTF-8.");
  }
}
