/* Khai báo API hóa đơn gộp theo căn hộ và quản lý, tiếp nhận quyên góp. */
package vn.bluemoon;

import static vn.bluemoon.DonationsModel.*;
import static vn.bluemoon.DonationsTypes.*;

import jakarta.validation.Valid;
import java.util.List;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api")
public class BillingCollectionsController {
  private final BillingCollectionsService service;

  public BillingCollectionsController(BillingCollectionsService service) {
    this.service = service;
  }

  @GetMapping("/household-invoices")
  public List<BillView> bills(@RequestParam(required = false) String period) {
    return service.bills(period);
  }

  @PostMapping("/household-invoices/collect")
  @ResponseStatus(HttpStatus.CREATED)
  public HouseholdCollection collect(
      @RequestAttribute("auth") ApiTypes.Session s,
      @Valid @RequestBody HouseholdCollectionBody body) {
    return service.collect(s.userId(), body);
  }

  @GetMapping("/donation-campaigns")
  public List<DonationCampaign> campaigns() {
    return service.campaigns();
  }

  @PostMapping("/donation-campaigns")
  @ResponseStatus(HttpStatus.CREATED)
  public DonationCampaign createCampaign(@Valid @RequestBody CampaignBody body) {
    return service.saveCampaign(null, body);
  }

  @PutMapping("/donation-campaigns/{id}")
  public DonationCampaign updateCampaign(@PathVariable long id, @Valid @RequestBody CampaignBody body) {
    return service.saveCampaign(id, body);
  }

  @GetMapping("/donations")
  public List<Donation> donations(@RequestParam(required = false) Long campaignId) {
    return service.donations(campaignId);
  }

  @PostMapping("/donations")
  @ResponseStatus(HttpStatus.CREATED)
  public Donation donate(@RequestAttribute("auth") ApiTypes.Session s, @Valid @RequestBody DonationBody body) {
    return service.donate(s.userId(), body);
  }
}
