/* Khai báo API xác thực, hồ sơ người dùng và quản lý căn hộ, cư dân, phương tiện, khoản thu, hóa đơn, thanh toán. */
package vn.bluemoon;

import static vn.bluemoon.ApiTypes.*;
import static vn.bluemoon.Model.*;

import jakarta.validation.Valid;
import java.util.List;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api")
public class ApiController {
  private final AuthService auth;
  private final BusinessService business;

  public ApiController(AuthService auth, BusinessService business) {
    this.auth = auth;
    this.business = business;
  }

  @PostMapping("/auth/login")
  public AuthResponse login(@Valid @RequestBody LoginBody body) {
    return auth.login(body);
  }

  @PostMapping("/auth/register")
  @ResponseStatus(HttpStatus.CREATED)
  public AuthResponse register(@Valid @RequestBody RegisterBody body) {
    return auth.register(body);
  }

  @GetMapping("/auth/me")
  public UserView me(@RequestAttribute("auth") Session s) {
    return auth.user(s.userId());
  }

  @PutMapping("/auth/profile")
  public UserView profile(
      @RequestAttribute("auth") Session s, @Valid @RequestBody ProfileBody body) {
    return auth.profile(s.userId(), body);
  }

  @PutMapping("/auth/password")
  @ResponseStatus(HttpStatus.NO_CONTENT)
  public void password(@RequestAttribute("auth") Session s, @Valid @RequestBody PasswordBody body) {
    auth.changePassword(s, body);
  }

  @PostMapping("/auth/logout")
  @ResponseStatus(HttpStatus.NO_CONTENT)
  public void logout(@RequestAttribute("auth") Session s) {
    auth.logout(s);
  }

  @GetMapping("/bootstrap")
  public Bootstrap bootstrap(@RequestAttribute("auth") Session s) {
    return business.bootstrap(s.userId());
  }

  @GetMapping("/apartments")
  public List<Apartment> apartments() {
    return business.apartments();
  }

  @PutMapping("/apartments/{id}")
  public Apartment updateApartment(
      @PathVariable long id, @Valid @RequestBody ApartmentUpdateBody b) {
    return business.updateApartment(id, b);
  }

  @GetMapping("/residents")
  public List<Resident> residents() {
    return business.residents();
  }

  @PostMapping("/residents")
  @ResponseStatus(HttpStatus.CREATED)
  public Resident createResident(@Valid @RequestBody ResidentBody b) {
    return business.saveResident(null, b);
  }

  @PutMapping("/residents/{id}")
  public Resident updateResident(@PathVariable long id, @Valid @RequestBody ResidentBody b) {
    return business.saveResident(id, b);
  }

  @DeleteMapping("/residents/{id}")
  @ResponseStatus(HttpStatus.NO_CONTENT)
  public void deleteResident(
      @PathVariable long id, @Valid @RequestBody(required = false) ResidentDepartureBody body) {
    business.deleteResident(id, body == null ? null : body.reason());
  }

  @GetMapping("/residency-events")
  public List<ResidencyEvent> events() {
    return business.residencyEvents();
  }

  @GetMapping("/vehicles")
  public List<Vehicle> vehicles() {
    return business.vehicles();
  }

  @PostMapping("/vehicles")
  @ResponseStatus(HttpStatus.CREATED)
  public Vehicle createVehicle(@Valid @RequestBody VehicleBody b) {
    return business.saveVehicle(null, b);
  }

  @PutMapping("/vehicles/{id}")
  public Vehicle updateVehicle(@PathVariable long id, @Valid @RequestBody VehicleBody b) {
    return business.saveVehicle(id, b);
  }

  @DeleteMapping("/vehicles/{id}")
  @ResponseStatus(HttpStatus.NO_CONTENT)
  public void deleteVehicle(@PathVariable long id) {
    business.deleteVehicle(id);
  }

  @GetMapping("/fees")
  public List<Fee> fees() {
    return business.fees();
  }

  @PostMapping("/fees")
  @ResponseStatus(HttpStatus.CREATED)
  public Fee createFee(@Valid @RequestBody FeeBody b) {
    return business.saveFee(null, b);
  }

  @PutMapping("/fees/{id}")
  public Fee updateFee(@PathVariable long id, @Valid @RequestBody FeeBody b) {
    return business.saveFee(id, b);
  }

  @DeleteMapping("/fees/{id}")
  @ResponseStatus(HttpStatus.NO_CONTENT)
  public void deleteFee(@PathVariable long id) {
    business.deleteFee(id);
  }

  @GetMapping("/invoices")
  public List<Invoice> invoices() {
    return business.invoices();
  }

  @PutMapping("/invoices/{id}")
  public Invoice amount(@PathVariable long id, @Valid @RequestBody InvoiceAmountBody b) {
    return business.setInvoiceAmount(id, b);
  }

  @GetMapping("/payments")
  public List<Payment> payments() {
    return business.payments();
  }

  @PostMapping("/payments")
  @ResponseStatus(HttpStatus.CREATED)
  public Payment collect(@RequestAttribute("auth") Session s, @Valid @RequestBody PaymentBody b) {
    return business.collect(s.userId(), b);
  }
}
