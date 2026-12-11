# BlueMoon — Quản lý chung cư

**BlueMoon** là ứng dụng web dành cho ban quản lý chung cư, hỗ trợ quản lý căn hộ, cư dân, phương tiện, hóa đơn, công nợ và quyên góp. Dữ liệu được lưu tập trung trong SQL Server; giao diện và API chạy riêng, kết nối qua HTTP.

Dự án sử dụng **React + TypeScript + Vite** cho giao diện và **Java 21 + Spring Boot** cho backend.

---

## Mục lục

- [Công nghệ và thư viện sử dụng](#công-nghệ-và-thư-viện-sử-dụng)
- [Tính năng chính](#tính-năng-chính)
- [Cấu trúc dự án](#cấu-trúc-dự-án)
- [Yêu cầu hệ thống](#yêu-cầu-hệ-thống)
- [Cách tải và chạy project](#cách-tải-và-chạy-project)
- [Cách build và kiểm thử](#cách-build-và-kiểm-thử)
- [Hướng dẫn sử dụng](#hướng-dẫn-sử-dụng)
- [Quy tắc nghiệp vụ chính](#quy-tắc-nghiệp-vụ-chính)
- [Báo cáo và tài liệu](#báo-cáo-và-tài-liệu)
- [Hạn chế hiện tại](#hạn-chế-hiện-tại)
- [Hướng phát triển](#hướng-phát-triển)
- [Ghi chú phát triển](#ghi-chú-phát-triển)
- [Trạng thái dự án](#trạng-thái-dự-án)

---

## Công nghệ và thư viện sử dụng

| Nhóm             | Công nghệ / thư viện                                  | Vai trò                                      |
| ---------------- | ----------------------------------------------------- | -------------------------------------------- |
| Giao diện        | React 19, TypeScript, Vite                            | Xây dựng trang quản lý và máy chủ phát triển |
| API              | Java 21, Spring Boot 3.5                              | Xử lý yêu cầu HTTP và nghiệp vụ              |
| Truy cập dữ liệu | Spring Data JPA, Hibernate, Microsoft JDBC            | Lưu trữ và transaction trên SQL Server       |
| Xác thực         | BCrypt, Bearer token                                  | Bảo vệ mật khẩu và phiên đăng nhập           |
| Database         | Microsoft SQL Server                                  | Lưu hồ sơ, hóa đơn và lịch sử thu tiền       |
| Biểu tượng       | Lucide React                                          | Icon dùng trong giao diện                    |
| Công cụ dữ liệu  | Python, PowerShell, sqlcmd                            | Tạo schema, migration và nạp seed            |
| Kiểm thử         | JUnit, MockMvc, H2, Node test runner, Testing Library | Kiểm tra nghiệp vụ và tương tác giao diện    |
| Đóng gói         | Maven, npm, Docker Compose, Nginx                     | Build và triển khai ứng dụng                 |

---

## Tính năng chính

- **Tài khoản quản lý:** đăng ký bằng mã nội bộ, đăng nhập, sửa hồ sơ và đổi mật khẩu.
- **Căn hộ và cư dân:** tra cứu căn hộ, quản lý thành viên, chủ hộ và lịch sử chuyển đến/chuyển đi.
- **Phương tiện:** đăng ký xe máy/ô tô, cập nhật chủ xe và theo dõi phí gửi xe.
- **Điện, nước:** quản lý công tơ, biểu giá, nhập chỉ số, xem trước và phát hành phí theo kỳ.
- **Internet thu hộ:** quản lý gói FPT, Viettel, VNPT và đăng ký theo kỳ hạn 1, 3, 6 hoặc 12 tháng.
- **Hóa đơn và thu phí:** gộp phí căn hộ theo kỳ, giữ hóa đơn internet riêng, thu nhiều lần và in chứng từ.
- **Quyên góp:** tạo từng quỹ, tiếp nhận theo hộ, xem top 10 và lịch sử đóng góp.
- **Tổng quan:** tổng hợp phải thu, đã thu, công nợ, quyên góp và biểu đồ thực nhận có zoom Ctrl + lăn chuột.

---

## Cấu trúc dự án

```text
blue_moon_prj/
├── backend/
│   ├── pom.xml
│   └── src/
│       ├── main/java/vn/bluemoon/   # API, xác thực, nghiệp vụ và entity
│       ├── main/resources/         # Cấu hình kết nối và môi trường chạy
│       └── test/                   # Kiểm thử tích hợp Java
├── frontend/
│   ├── src/
│   │   ├── App.tsx                 # Phiên làm việc và điều hướng
│   │   ├── components/             # Thành phần giao diện
│   │   ├── lib/                    # Định dạng, cách tính đã chốt và in chứng từ
│   │   └── data/                   # Danh mục quốc gia
│   ├── public/                     # Ảnh, biểu tượng và dữ liệu địa lý
│   └── tests/                      # Kiểm thử báo cáo và tương tác
├── database/
│   ├── 01-create-database.sql
│   ├── 02-schema.sql
│   ├── 03-verify.sql
│   ├── 04-application-user.sql
│   ├── migrations/                 # Các thay đổi schema theo thứ tự
│   ├── seeds/                      # Bộ sinh dữ liệu và kiểm thử Python
│   └── tests/                      # Kiểm thử SQL và migration
├── scripts/                        # Thiết lập, seed, chạy/dừng và kiểm thử
├── deployment/                     # Dockerfile và Nginx
├── docker-compose.yml
├── start-dev.ps1
├── .env.example
└── README.md
```

---

## Yêu cầu hệ thống

| Thành phần                  | Yêu cầu                                                                  |
| --------------------------- | ------------------------------------------------------------------------ |
| Hệ điều hành cho các script | Windows, PowerShell 5.1+                                                 |
| Java                        | JDK 21 trở lên                                                           |
| Node.js                     | 22.12+ hoặc 24 LTS, có npm                                               |
| Database                    | SQL Server 2019+ đang chạy                                               |
| Kết nối SQL                 | Bật TCP/IP và SQL Server Authentication; cấu hình đúng cổng JDBC         |
| sqlcmd                      | Có trong PATH; tài khoản Windows chạy script có quyền tạo database/login |
| Python                      | 3.10+ để chạy bộ sinh seed và kiểm thử dữ liệu                           |
| Maven                       | Launcher tìm Maven có sẵn hoặc tải bản 3.9.11 vào `.tools/`              |
| SSMS / Docker Desktop       | Tùy chọn; SSMS hỗ trợ quản lý SQL, Docker hỗ trợ đóng gói                |

Lần thiết lập đầu cần Internet để tải dependency. Mặc định các script dùng SQL Server tại `localhost`, database `bluemoon`; backend kết nối TCP `127.0.0.1:1433`.

---

## Cách tải và chạy project

Các lệnh bên dưới chạy trong **PowerShell tại thư mục gốc của project**.

### 1. Tải source code

Thay `<repository-url>` bằng địa chỉ repository của nhóm, hoặc tải ZIP và giải nén:

```powershell
git clone <repository-url> blue_moon_prj
cd blue_moon_prj
```

### 2. Thiết lập database và cấu hình máy mới

Với SQL Server cục bộ chưa có database/login của BlueMoon, chạy:

```powershell
powershell -ExecutionPolicy Bypass -File .\scripts\setup-sqlserver.ps1
```

Script tạo database, áp dụng schema/migration, tạo SQL login `bluemoon_app` và sinh file `.env` chứa cấu hình riêng. Bước này chưa tạo dữ liệu nghiệp vụ hoặc tài khoản đăng nhập web.

Nếu đã có database/login, sao chép `.env.example` thành `.env` khi chưa có file cấu hình, điền `DB_URL`, `DB_USERNAME`, `DB_PASSWORD`, `REGISTRATION_CODE` rồi áp dụng migration:

```powershell
powershell -ExecutionPolicy Bypass -File .\scripts\apply-database.ps1
```

SQL login trong `DB_USERNAME` phải được gán user trong database và có quyền qua role `bluemoon_runtime`; tham khảo `database/04-application-user.sql` khi cần thiết lập quyền kết nối. File này dùng tên mặc định; nếu đổi tên database/login, điều chỉnh trong bản query riêng khi thực hiện.

`setup/apply/seed` dùng Windows Authentication qua `sqlcmd -E`, không tự đọc đích SQL từ `.env`. Với instance hoặc tên database khác, truyền cùng `-Server` và `-Database` cho các script. Ví dụ một instance đã được cấu hình nghe TCP 1433 thì dùng lệnh sau thay cho lệnh setup mặc định:

```powershell
powershell -ExecutionPolicy Bypass -File .\scripts\setup-sqlserver.ps1 -Server '.\SQLEXPRESS' -Database bluemoon -JdbcServer '127.0.0.1:1433'
```

Đổi `-JdbcServer` theo đúng địa chỉ/cổng thực tế của SQL Server. Nếu cấu hình `.env` thủ công, `DB_URL` cũng phải trỏ tới database đó. Giữ ứng dụng dừng trong lúc thiết lập schema và nạp seed.

### 3. Nạp bộ seed hiện tại

Trên database mới, chạy:

```powershell
powershell -ExecutionPolicy Bypass -File .\scripts\seed-demo.ps1 -AsOf '2026-12-04' -RandomSeed 1082026
```

Đây là **ngày chốt 04/12/2026** và **mã seed 1082026** của bộ dữ liệu sinh hiện tại. Giữ cùng phiên bản source và hai tham số này trên các máy để tái tạo cùng bộ dữ liệu ban đầu; nếu bỏ `-AsOf`, script sẽ lấy ngày chạy.

Bộ seed gồm 194 căn hộ, cư dân, phương tiện, hóa đơn/thu tiền, 6 quỹ quyên góp, 388 công tơ và các gói/đăng ký internet. Lịch sử điện, nước và internet đã được nạp đầy đủ từ **07/2026**; không cần chạy thêm script chuyển dữ liệu cũ.

Nếu dùng instance ở ví dụ trên, lệnh tương ứng là:

```powershell
powershell -ExecutionPolicy Bypass -File .\scripts\seed-demo.ps1 -Server '.\SQLEXPRESS' -Database bluemoon -AsOf '2026-12-04' -RandomSeed 1082026
```

Seed chỉ nạp lần đầu khi các bảng nghiệp vụ rỗng, giữ nguyên tài khoản có sẵn. Chạy lại cùng bộ seed không thêm trùng; đổi bộ seed hoặc dữ liệu đã chỉnh sửa có thể bị từ chối. Seed không dùng để đặt lại database đang sử dụng và không sao chép các thao tác đã nhập trên máy khác.

Các file SQL, báo cáo JSON/CSV được sinh trong `.run/demo-seed/`; không cần đưa thư mục này lên Git.

### 4. Khởi động ứng dụng

```powershell
powershell -ExecutionPolicy Bypass -File .\start-dev.ps1
```

Launcher kiểm tra công cụ, cài dependency giao diện bằng `npm ci`, sau đó chạy cả backend và frontend. Launcher có thể tự thiết lập SQL ở lần đầu nếu chưa có cấu hình, nhưng **không tự nạp seed**.

- Giao diện: **http://localhost:5180**.
- API: **http://localhost:8080/api**.
- Giữ terminal hoạt động trong thời gian sử dụng; lần khởi động đầu có thể mất vài phút.

### 5. Tạo tài khoản và đăng nhập

Mở giao diện, chọn **Đăng ký**, nhập thông tin tài khoản và mã `REGISTRATION_CODE` trong `.env`, sau đó đăng nhập. Bộ seed không tạo tài khoản `admin` hoặc mật khẩu mặc định. SQL login `bluemoon_app` là tài khoản kết nối database, tách biệt với tài khoản trên web.

### 6. Dừng hoặc mở lại server

Nhấn **Ctrl+C** trong terminal đang chạy, hoặc mở terminal khác tại thư mục project:

```powershell
powershell -ExecutionPolicy Bypass -File .\scripts\stop-dev.ps1
```

Những lần sau chỉ chạy lại `start-dev.ps1`; dữ liệu nằm trong SQL Server nên không cần nạp seed lại.

---

## Cách build và kiểm thử

Sau khi launcher đã chuẩn bị Maven và dependency, chạy:

```powershell
npm --prefix frontend run format:check
npm --prefix frontend test
npm --prefix frontend run build
.\.tools\apache-maven-3.9.11\bin\mvn.cmd -B -f backend/pom.xml package
python -m unittest discover -s database/seeds -p 'test_*.py'
```

Nếu launcher dùng Maven có sẵn trong PATH, thay đường dẫn `.tools` bằng `mvn`. Kết quả build nằm trong `frontend/dist/` và `backend/target/`; backend tạo `bluemoon-api-1.0.0.jar`. Lệnh Maven ở trên cũng chạy kiểm thử Java, mặc định dùng H2 trong bộ nhớ.

Kiểm thử SQL Server trên database tạm riêng:

```powershell
powershell -ExecutionPolicy Bypass -File .\scripts\test-mssql.ps1 -HttpSmoke -DemoSeed
```

Với instance khác, thêm `-Server '.\SQLEXPRESS'` hoặc tên server tương ứng vào lệnh kiểm thử để khớp đích SQL trong `.env`.

Để chạy bằng Docker, đặt `SQLSERVER_HOST`, `SQLSERVER_PORT`, `SQLSERVER_DATABASE` trong `.env` theo đúng database đã thiết lập, cùng `DB_USERNAME`, `DB_PASSWORD` và `REGISTRATION_CODE`. Với SQL Server trên máy Windows chạy Docker Desktop, host thường là `host.docker.internal`; Compose dùng các biến `SQLSERVER_*` để tạo kết nối, không dùng `DB_URL`.

Cho phép container kết nối SQL Server rồi chạy `docker compose up --build -d`. Giao diện mặc định ở **http://localhost:3000**; dừng bằng `docker compose down`. Docker không tự tạo hoặc nạp database, nên vẫn cần hoàn thành bước thiết lập và seed trước đó.

---

## Hướng dẫn sử dụng

| Trang               | Thao tác chính                                                                |
| ------------------- | ----------------------------------------------------------------------------- |
| Tổng quan           | Chọn kỳ, xem biểu đồ/bảng năm và lọc căn hộ theo công nợ                      |
| Căn hộ              | Tra cứu và cập nhật thông tin chủ sở hữu, tình trạng sử dụng                  |
| Cư dân              | Thêm/sửa hồ sơ, chuyển căn và xem lịch sử cư trú                              |
| Khoản thu           | Thiết lập phí, nhập chỉ số điện/nước, quản lý gói internet                    |
| Thu phí             | Bấm mã hóa đơn để xem, thu tiền tại dòng hóa đơn; quản lý quyên góp phía dưới |
| Phương tiện         | Đăng ký, chỉnh sửa và xóa xe ngừng sử dụng                                    |
| Tài khoản & bảo mật | Cập nhật hồ sơ và đổi mật khẩu                                                |

Giữ **Ctrl + lăn chuột** trong vùng biểu đồ để thu/phóng. Giữ và kéo ngang danh sách quỹ để xem thêm các mục quyên góp.

---

## Quy tắc nghiệp vụ chính

- Phí dịch vụ, quản lý, gửi xe và điện/nước được tổng hợp thành **một hóa đơn căn hộ cho mỗi kỳ**; internet có hóa đơn riêng.
- Điện/nước tính từ chỉ số và biểu giá lũy tiến; các số liệu, thuế và cách tính được chốt trên hóa đơn.
- Internet thu trọn chu kỳ **30/90/180/360 ngày**. Đổi gói giữa chừng vẫn phải thanh toán đủ chu kỳ đã đăng ký trước đó.
- Một hóa đơn có thể thu nhiều lần, tổng thu không vượt số còn thiếu. Thu hóa đơn gộp phân bổ vào các đầu mục trong cùng transaction.
- Quyên góp theo hộ và mục đích, không tạo hóa đơn hoặc công nợ.
- **Đã thu cho kỳ** tính theo kỳ hóa đơn; **thực thu hóa đơn trong kỳ** tính theo ngày nhận tiền; **thực nhận ở Tổng quan** cộng thêm quyên góp nhận trong kỳ.
- Tiền lưu bằng VND nguyên. Cập nhật thông tin hoặc cấu hình hiện tại không tự tính lại hóa đơn đã phát hành.

---

## Báo cáo và tài liệu

- `database/`: schema, migration và các bước kiểm tra cấu trúc bằng SQL.
- `backend/src/test/`, `frontend/tests/`, `database/seeds/test_historical_billing.py`: kiểm thử nghiệp vụ và dữ liệu.
- `.run/demo-seed/demo-summary.json`, `demo-financial.csv`: số lượng bản ghi và tổng hợp tài chính của lần sinh seed.
- `.env.example`: mẫu cấu hình cho máy mới; mỗi máy tự tạo `.env` riêng.

---

## Hạn chế hiện tại

- Tài khoản phục vụ ban quản lý; chưa có cổng đăng nhập riêng cho cư dân.
- Danh mục căn hộ cố định, không thêm/xóa căn hộ qua giao diện.
- Thu tiền được nhân viên ghi nhận; chưa tích hợp cổng thanh toán hoặc đối soát ngân hàng tự động.
- Các script thiết lập/chạy nhanh hiện dành cho Windows PowerShell; SQL Server được vận hành bên ngoài ứng dụng.

## Hướng phát triển

- Bổ sung cổng cư dân để tra cứu hóa đơn và lịch sử thanh toán.
- Tích hợp đối soát chuyển khoản, thông báo nhắc phí và xuất báo cáo.
- Bổ sung công cụ sao lưu, khôi phục và triển khai theo môi trường.

---

## Ghi chú phát triển

Các file chức năng có chú thích vai trò. Thay đổi schema thông qua migration có thứ tự; backend dùng `ddl-auto=validate`, không tự cập nhật schema. Giữ các nhánh đọc dữ liệu lịch sử và thông tin cách tính đã chốt.

Giữ `package-lock.json`, migration, dữ liệu địa lý cùng giấy phép trong Git. `.env`, `.run/`, `.tools/`, dependency, bản build, log và bản sao lưu được loại bằng `.gitignore`; không đưa mật khẩu hoặc cấu hình riêng của máy lên repository.

## Trạng thái dự án

Các luồng quản lý, thu phí, điện/nước, internet và quyên góp đã có kiểm thử frontend/backend/Python. Project có thể chạy cục bộ hoặc đóng gói bằng Docker; dùng các lệnh ở mục **Cách build và kiểm thử** để xác nhận trên máy mới.
