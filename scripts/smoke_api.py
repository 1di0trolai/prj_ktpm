"""Kiểm tra luồng API đầy đủ qua HTTP trên cơ sở dữ liệu kiểm thử biệt lập.

Run through scripts/test-mssql.ps1 -HttpSmoke, which provisions apartment HTTP-601.
Creates persistent test records and receipts; does not delete accounting history.
"""
import concurrent.futures
from datetime import datetime
import json
import os
import sys
import time
import urllib.error
import urllib.request

BASE = (sys.argv[1] if len(sys.argv) > 1 else "http://localhost:18080").rstrip("/") + "/api"
TOKEN = ""
COUNT = 0


def same_receipt(actual, expected):
    # SQL Server stores DATETIMEOFFSET(6), while Java Instant may contain nanoseconds.
    assert {k: v for k, v in actual.items() if k != "paidAt"} == {k: v for k, v in expected.items() if k != "paidAt"}
    actual_time = datetime.fromisoformat(actual["paidAt"].replace("Z", "+00:00"))
    expected_time = datetime.fromisoformat(expected["paidAt"].replace("Z", "+00:00"))
    assert abs((actual_time - expected_time).total_seconds()) <= 0.000001


def call(method, path, body=None, expected=200, token=None):
    global COUNT
    data = None if body is None else json.dumps(body).encode("utf-8")
    headers = {"Content-Type": "application/json"}
    auth = TOKEN if token is None else token
    if auth:
        headers["Authorization"] = "Bearer " + auth
    request = urllib.request.Request(BASE + path, data, headers, method=method)
    try:
        with urllib.request.urlopen(request, timeout=20) as response:
            status, raw = response.status, response.read()
    except urllib.error.HTTPError as error:
        status, raw = error.code, error.read()
    parsed = json.loads(raw) if raw else None
    allowed = expected if isinstance(expected, tuple) else (expected,)
    assert status in allowed, (method, path, status, expected, parsed)
    COUNT += 1
    return parsed


def main():
    global TOKEN
    if os.environ.get("SMOKE_ALLOW_WRITES") != "1":
        raise SystemExit("Set SMOKE_ALLOW_WRITES=1 only for an isolated test database with the HTTP-601 fixture.")
    registration_code = os.environ["SMOKE_REGISTRATION_CODE"]
    suffix = str(time.time_ns())[-10:]
    call("GET", "/bootstrap", expected=401, token="")
    username = "smoke" + suffix
    call("POST", "/auth/login", {"username": username, "password": "incorrect"}, expected=401)
    result = call("POST", "/auth/register", {
        "username": username, "password": "TestBlueMoon@123", "fullName": "Quản lý kiểm thử",
        "email": username + "@example.com", "registrationCode": registration_code
    }, expected=201)
    TOKEN = result["token"]
    initial = call("GET", "/bootstrap")
    for collection in ("residents", "residencyEvents", "vehicles", "fees", "invoices", "payments", "campaigns", "donations"):
        assert initial[collection] == [], "Test database must be empty: " + collection
    assert len(initial["apartments"]) == 1 and initial["apartments"][0]["code"] == "HTTP-601", "Test apartment fixture is missing."
    assert result["user"]["username"] == username

    call("POST", "/apartments", {
        "code": "TEST-" + suffix, "floor": 6, "area": 80.5,
        "ownerName": "Hộ kiểm thử", "phone": "0901234567", "status": "OCCUPIED"
    }, expected=405)
    call("DELETE", "/apartments/" + str(initial["apartments"][0]["id"]), expected=405)
    apartments = call("GET", "/apartments")
    assert apartments == initial["apartments"], "Disabled apartment creation/deletion must not change the catalog."
    apartment_id = apartments[0]["id"]
    resident = call("POST", "/residents", {
        "apartmentId": apartment_id, "fullName": "Cư dân kiểm thử", "dateOfBirth": "1990-01-01",
        "gender": "OTHER", "identityNumber": "TEST" + suffix, "phone": "0901234567",
        "relationship": "Chủ hộ", "status": "PERMANENT", "reason": "Chuyển đến theo hợp đồng thuê."
    }, expected=(200, 201))
    events = call("GET", "/residency-events")
    assert len(events) == 1 and events[0]["type"] == "MOVE_IN" and events[0]["residentName"] == resident["fullName"]
    assert events[0]["reason"] == "Chuyển đến theo hợp đồng thuê."
    call("POST", "/residency-events", {}, expected=405)
    call("DELETE", "/residents/" + str(resident["id"]), {"reason": "Chuyển nơi sinh sống."}, expected=204)
    call("DELETE", "/residents/" + str(resident["id"]), expected=204)
    model = call("GET", "/bootstrap")
    assert model["residents"] == [] and len(model["residencyEvents"]) == 2
    assert model["residencyEvents"][0]["type"] == "MOVE_OUT"
    assert model["residencyEvents"][0]["reason"] == "Chuyển nơi sinh sống."
    assert "endDate" not in model["residencyEvents"][0]

    vehicles = []
    for vehicle_type, plate in [("CAR", "CAR-"), ("MOTORBIKE", "MOTO-")]:
        vehicles.append(call("POST", "/vehicles", {"apartmentId": apartment_id, "type": vehicle_type,
                        "plate": plate + suffix, "ownerName": "Nguyễn Minh Anh", "brand": "Toyota" if vehicle_type == "CAR" else "Honda"}, expected=(200, 201)))
    assert all("active" not in vehicle for vehicle in vehicles)
    assert all(vehicle["ownerName"] == "Nguyễn Minh Anh" for vehicle in vehicles)
    assert [vehicle["brand"] for vehicle in vehicles] == ["Toyota", "Honda"]

    def fee_body(kind, calculation, unit_price=0, mandatory=True):
        return {"name": "Kiểm thử " + kind + " " + suffix, "type": kind,
                "calculation": calculation, "unitPrice": unit_price, "period": "2098-12",
                "dueDate": "2098-12-28", "mandatory": mandatory, "description": "API acceptance test"}

    call("POST", "/fees", fee_body("SERVICE", "AREA", 1000), expected=(400, 422))
    service = call("POST", "/fees", fee_body("SERVICE", "AREA", 5000), expected=(200, 201))
    parking = call("POST", "/fees", fee_body("PARKING", "VEHICLE"), expected=(200, 201))
    call("POST", "/fees", fee_body("WATER", "MANUAL"), expected=400)
    tariff = call("POST", "/billing/tariffs", {"type": "WATER", "name": "Nước kiểm thử", "effectiveFrom": "2098-12-01",
        "tiers": [{"upperLimit": None, "unitPrice": 10000}], "vatPercent": 0, "otherFeePercent": 0}, expected=201)
    meter = call("POST", "/billing/meters", {"apartmentId": apartment_id, "type": "WATER", "serial": "HTTP-W-" + suffix,
        "initialReading": 100, "installedOn": "2098-12-01"}, expected=201)
    draft = call("POST", "/billing/utility-batches", {"type": "WATER", "period": "2098-12", "tariffId": tariff["id"], "dueDate": "2098-12-28"}, expected=201)
    batch_path = "/billing/utility-batches/" + str(draft["batch"]["id"])
    call("POST", batch_path + "/publish", {"previewToken": draft["previewToken"], "acknowledgeWarnings": True}, expected=400)
    call("PUT", batch_path + "/readings", {"readings": [{"meterId": meter["id"], "currentValue": 125}]})
    preview = call("POST", batch_path + "/preview", {})
    assert preview["total"] == 250000 and preview["canPublish"]
    published = call("POST", batch_path + "/publish", {"previewToken": preview["previewToken"], "acknowledgeWarnings": True})
    manual = {"id": published["batch"]["feeId"]}
    # Real HTTP concurrency: repeated publication must return one existing fee.
    with concurrent.futures.ThreadPoolExecutor(max_workers=2) as executor:
        repeats = list(executor.map(lambda _: call("POST", batch_path + "/publish", {"previewToken": preview["previewToken"], "acknowledgeWarnings": True}), range(2)))
    assert all(result["batch"]["feeId"] == manual["id"] for result in repeats)
    plan = call("POST", "/billing/internet-plans", {"name": "Gói HTTP", "provider": "FPT", "termMonths": 1,
        "monthlyPrice": 310000, "description": "Thu hộ qua tòa nhà"}, expected=201)
    subscription = call("POST", "/billing/internet-subscriptions", {"apartmentId": apartment_id, "planId": plan["id"], "startDate": "2098-12-16"}, expected=201)
    internet = call("GET", "/billing/internet-preview?period=2098-12&dueDate=2098-12-28")
    assert internet["total"] == internet["pendingTotal"] == 310000
    published_internet = call("POST", "/billing/internet-publish", {"period": "2098-12", "dueDate": "2098-12-28", "previewToken": internet["previewToken"]})
    assert published_internet["published"] and published_internet["total"] == 310000
    original_internet = next(i for i in call("GET", "/bootstrap")["invoices"] if i["feeId"] == published_internet["feeId"])
    # A mid-cycle switch keeps the complete old charge and issues only the new cycle.
    call("PUT", "/billing/internet-subscriptions/" + str(subscription["id"]), {"endDate": "2098-12-20"})
    annual_plan = call("POST", "/billing/internet-plans", {"name": "Gói năm HTTP", "provider": "VNPT", "termMonths": 12,
        "monthlyPrice": 200000, "description": "Chu kỳ cố định 360 ngày"}, expected=201)
    call("POST", "/billing/internet-subscriptions", {"apartmentId": apartment_id, "planId": annual_plan["id"], "startDate": "2098-12-20"}, expected=201)
    supplement = call("GET", "/billing/internet-preview?period=2098-12&dueDate=2098-12-28")
    assert supplement["pendingTotal"] == 2400000 and supplement["issuedTotal"] == 310000
    with concurrent.futures.ThreadPoolExecutor(max_workers=2) as executor:
        annual_results = list(executor.map(lambda _: call("POST", "/billing/internet-publish", {
            "period": "2098-12", "dueDate": "2098-12-28", "previewToken": supplement["previewToken"]}), range(2)))
    assert all(r["published"] and r["pendingTotal"] == 0 and r["total"] == 2710000 for r in annual_results)
    # Editing the catalog never reprices a registered contract; no monthly annual charge.
    call("PUT", "/billing/internet-plans/" + str(annual_plan["id"]), {"name": "Gói đã đổi giá", "provider": "VNPT", "termMonths": 12,
        "monthlyPrice": 250000, "description": "Chỉ dành cho đăng ký mới"})
    no_renewal = call("GET", "/billing/internet-preview?period=2099-01&dueDate=2099-01-28")
    assert no_renewal["rows"] == [] and no_renewal["total"] == 0
    renewal = call("GET", "/billing/internet-preview?period=2099-12&dueDate=2099-12-28")
    assert renewal["pendingTotal"] == 2400000 and renewal["rows"][0]["cycles"] == 1
    assert next(i for i in call("GET", "/bootstrap")["invoices"] if i["id"] == original_internet["id"]) == original_internet
    call("POST", "/fees", fee_body("CONTRIBUTION", "FIXED", 100000, False), expected=400)
    campaign = call("POST", "/donation-campaigns", {"name": "Quỹ kiểm thử " + suffix,
        "description": "Quyên góp độc lập, không có hóa đơn", "active": True}, expected=(200, 201))
    call("POST", "/fees", fee_body("SERVICE", "AREA", 5000), expected=409)
    model = call("GET", "/bootstrap")

    def invoice(fee):
        return next(i for i in model["invoices"] if i["feeId"] == fee["id"] and i["apartmentId"] == apartment_id)

    service_invoice = invoice(service)
    assert service_invoice["amount"] == 402500, service_invoice
    assert invoice(parking)["amount"] == 1270000
    assert invoice(manual)["amount"] == 250000 and invoice(manual)["billingDetails"]
    call("PUT", "/invoices/" + str(invoice(manual)["id"]), {"amount": 250000}, expected=400)
    call("PUT", "/invoices/" + str(service_invoice["id"]), {"amount": 1}, expected=(400, 409, 422))

    def payment(invoice_id, amount):
        return {"invoiceId": invoice_id, "amount": amount, "method": "CASH",
                "payerName": "Hộ kiểm thử", "note": "Kiểm thử nghiệp vụ"}

    call("POST", "/payments", payment(service_invoice["id"], 402501), expected=(400, 409, 422))
    call("POST", "/payments", payment(service_invoice["id"], 0), expected=(400, 422))
    receipt = call("POST", "/payments", payment(service_invoice["id"], 100000), expected=(200, 201))
    assert receipt["receiptNumber"] and receipt["collectorName"]
    call("PUT", "/fees/" + str(service["id"]), fee_body("SERVICE", "AREA", 6000), expected=409)
    call("DELETE", "/fees/" + str(service["id"]), expected=409)
    donation = call("POST", "/donations", {"campaignId": campaign["id"], "apartmentId": apartment_id,
        "amount": 150000, "method": "CASH", "note": "Đóng góp không giới hạn bởi mức đề xuất"}, expected=(200, 201))
    assert donation["receiptNumber"] and donation["collectorName"]
    saved_donations = call("GET", "/donations?campaignId=" + str(campaign["id"]))
    assert len(saved_donations) == 1
    same_receipt(saved_donations[0], donation)

    # Two collectors attempt the same final payment concurrently; exactly one succeeds.
    def collect(_):
        return call("POST", "/payments", payment(service_invoice["id"], 302500), expected=(200, 201, 400, 409, 422))

    with concurrent.futures.ThreadPoolExecutor(max_workers=2) as executor:
        attempts = list(executor.map(collect, range(2)))
    assert sum("receiptNumber" in attempt for attempt in attempts) == 1, attempts
    bills = call("GET", "/household-invoices?period=2098-12")
    assert len(bills) == 1 and bills[0]["amount"] == 1922500 and bills[0]["remaining"] == 1520000
    assert {item["type"] for item in bills[0]["items"]} == {"SERVICE", "PARKING", "WATER"}
    grouped_body = {"apartmentId": apartment_id, "period": "2098-12", "amount": 1520000,
        "method": "BANK_TRANSFER", "note": "Thu một hóa đơn căn hộ"}
    call("POST", "/household-invoices/collect", {**grouped_body, "amount": 1520001}, expected=400)
    grouped = call("POST", "/household-invoices/collect", grouped_body, expected=(200, 201))
    assert grouped["bill"]["remaining"] == 0 and grouped["bill"]["status"] == "PAID"
    assert len(grouped["payments"]) == 2 and sum(p["amount"] for p in grouped["payments"]) == 1520000
    assert all(p["collectionId"] == grouped["collectionId"] for p in grouped["payments"])
    call("PUT", "/donation-campaigns/" + str(campaign["id"]), {"name": campaign["name"], "description": "Đã kết thúc", "active": False})
    call("POST", "/donations", {"campaignId": campaign["id"], "apartmentId": apartment_id, "amount": 1000}, expected=409)
    call("DELETE", "/vehicles/" + str(vehicles[0]["id"]), expected=204)
    final = call("GET", "/bootstrap")
    assert len(final["vehicles"]) == 1 and final["vehicles"][0]["id"] == vehicles[1]["id"]
    assert next(i for i in final["invoices"] if i["id"] == invoice(parking)["id"])["amount"] == 1270000
    paid = next(i for i in final["invoices"] if i["id"] == service_invoice["id"])
    assert paid["status"] == "PAID" and paid["paidAmount"] == paid["amount"]
    assert len(final["donations"]) == 1
    same_receipt(final["donations"][0], donation)
    assert not any(f["type"] == "CONTRIBUTION" for f in final["fees"])
    assert next(i for i in final["invoices"] if i["id"] == original_internet["id"])["paidAmount"] == 0
    assert not any(p["invoiceId"] == original_internet["id"] for p in grouped["payments"])

    # Account registration is restricted by the manager's registration code.
    account = {"username": "test" + suffix, "fullName": "Nhân viên kiểm thử",
               "email": "test" + suffix + "@example.com", "password": "TestBlueMoon@123", "registrationCode": "invalid"}
    call("POST", "/auth/register", account, expected=(400, 403), token="")
    account["registrationCode"] = registration_code
    new_account = call("POST", "/auth/register", account, expected=(200, 201), token="")
    new_token = new_account["token"]
    profile = call("PUT", "/auth/profile", {"fullName": "Nhân viên đã sửa", "email": account["email"]}, token=new_token)
    assert profile["fullName"] == "Nhân viên đã sửa"
    call("PUT", "/auth/password", {"currentPassword": account["password"], "newPassword": "ChangedBlueMoon@123"}, expected=(200, 204), token=new_token)
    call("POST", "/auth/login", {"username": account["username"], "password": account["password"]}, expected=401, token="")
    relogin = call("POST", "/auth/login", {"username": account["username"], "password": "ChangedBlueMoon@123"}, token="")
    call("POST", "/auth/logout", expected=(200, 204), token=relogin["token"])
    call("GET", "/auth/me", expected=401, token=relogin["token"])
    print(f"PASS: {COUNT} HTTP requests; auth, CRUD, residency, metered bills, separate Internet cycles, household collection, independent donations and concurrent publication/collection.")


if __name__ == "__main__":
    main()
