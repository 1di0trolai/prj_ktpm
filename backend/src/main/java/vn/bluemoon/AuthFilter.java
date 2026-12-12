/* Kiểm tra Bearer token của các API được bảo vệ và gắn phiên đăng nhập vào yêu cầu. */
package vn.bluemoon;

import com.fasterxml.jackson.databind.ObjectMapper;
import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import java.io.IOException;
import java.util.Map;
import org.springframework.core.annotation.Order;
import org.springframework.stereotype.Component;
import org.springframework.web.filter.OncePerRequestFilter;

@Component
@Order(10)
public class AuthFilter extends OncePerRequestFilter {
  private final AuthService auth;
  private final ObjectMapper json;

  public AuthFilter(AuthService auth, ObjectMapper json) {
    this.auth = auth;
    this.json = json;
  }

  @Override
  protected boolean shouldNotFilter(HttpServletRequest request) {
    String path = request.getRequestURI().substring(request.getContextPath().length());
    return !path.startsWith("/api/")
        || request.getMethod().equals("OPTIONS")
        || (request.getMethod().equals("POST")
            && (path.equals("/api/auth/login") || path.equals("/api/auth/register")));
  }

  @Override
  protected void doFilterInternal(
      HttpServletRequest request, HttpServletResponse response, FilterChain chain)
      throws ServletException, IOException {
    response.setHeader("Cache-Control", "no-store");
    try {
      String header = request.getHeader("Authorization");
      if (header == null || !header.startsWith("Bearer ")) throw ApiException.unauthorized();
      request.setAttribute("auth", auth.resolve(header.substring(7).trim()));
    } catch (ApiException e) {
      response.setStatus(e.status.value());
      response.setContentType("application/json");
      response.setCharacterEncoding("UTF-8");
      json.writeValue(response.getWriter(), Map.of("message", e.getMessage()));
      return;
    }
    chain.doFilter(request, response);
  }
}
