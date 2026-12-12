/* Khai báo API biểu giá, công tơ, kỳ chỉ số điện/nước, gói internet và đăng ký sử dụng. */
package vn.bluemoon;

import static vn.bluemoon.BillingModel.*;
import static vn.bluemoon.BillingTypes.*;

import jakarta.validation.Valid;
import java.time.LocalDate;
import java.util.List;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/billing")
public class BillingController {
  private final BillingService billing;

  public BillingController(BillingService billing) {
    this.billing = billing;
  }

  @GetMapping("/setup")
  public Setup setup() {
    return billing.setup();
  }

  @PostMapping("/tariffs")
  @ResponseStatus(HttpStatus.CREATED)
  public UtilityTariff tariff(@Valid @RequestBody TariffBody b) {
    return billing.createTariff(b);
  }

  @PostMapping("/meters")
  @ResponseStatus(HttpStatus.CREATED)
  public UtilityMeter meter(@Valid @RequestBody MeterBody b) {
    return billing.createMeter(b);
  }

  @PutMapping("/meters/{id}")
  public UtilityMeter retire(@PathVariable long id, @Valid @RequestBody MeterRetirementBody b) {
    return billing.retireMeter(id, b);
  }

  @PostMapping("/utility-batches")
  @ResponseStatus(HttpStatus.CREATED)
  public BatchView create(
      @RequestAttribute("auth") ApiTypes.Session s, @Valid @RequestBody BatchBody b) {
    return billing.createBatch(s.userId(), b);
  }

  @GetMapping("/utility-batches")
  public List<BatchView> batches(@RequestParam String period) {
    return billing.batches(period);
  }

  @GetMapping("/utility-batches/{id}")
  public BatchView batch(@PathVariable long id) {
    return billing.batch(id);
  }

  @PutMapping("/utility-batches/{id}")
  public BatchView settings(@PathVariable long id, @Valid @RequestBody BatchSettingsBody b) {
    return billing.updateBatch(id, b);
  }

  @PutMapping("/utility-batches/{id}/readings")
  public BatchView readings(@PathVariable long id, @Valid @RequestBody ReadingsBody b) {
    return billing.saveReadings(id, b);
  }

  @PostMapping("/utility-batches/{id}/preview")
  public BatchView preview(@PathVariable long id) {
    return billing.preview(id);
  }

  @PostMapping("/utility-batches/{id}/publish")
  public BatchView publish(@PathVariable long id, @Valid @RequestBody PublishBody b) {
    return billing.publish(id, b);
  }

  @PostMapping("/internet-plans")
  @ResponseStatus(HttpStatus.CREATED)
  public InternetPlan createPlan(@Valid @RequestBody PlanBody b) {
    return billing.savePlan(null, b);
  }

  @PutMapping("/internet-plans/{id}")
  public InternetPlan updatePlan(@PathVariable long id, @Valid @RequestBody PlanBody b) {
    return billing.savePlan(id, b);
  }

  @PostMapping("/internet-subscriptions")
  @ResponseStatus(HttpStatus.CREATED)
  public InternetSubscription subscribe(@Valid @RequestBody SubscriptionBody b) {
    return billing.createSubscription(b);
  }

  @PutMapping("/internet-subscriptions/{id}")
  public InternetSubscription endSubscription(
      @PathVariable long id, @Valid @RequestBody SubscriptionEndBody b) {
    return billing.endSubscription(id, b);
  }

  @GetMapping("/internet-preview")
  public InternetPreview internetPreview(
      @RequestParam String period, @RequestParam LocalDate dueDate) {
    return billing.internetPreview(period, dueDate);
  }

  @PostMapping("/internet-publish")
  public InternetPreview publishInternet(@Valid @RequestBody InternetPublishBody b) {
    return billing.publishInternet(b);
  }
}
