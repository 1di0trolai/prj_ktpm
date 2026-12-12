/* Khởi tạo phiên làm việc, điều hướng và kết nối các trang quản lý với dữ liệu hệ thống. */
import "./utility-billing.css";
import "./utility-settings.css";
import "./internet-settings.css";
import "./overview.css";
import "./financial-history.css";
import "./cash-chart.css";
import "./financial-year-table.css";
import "./month-picker.css";
import "./collections.css";
import {
  useState,
  useCallback,
  useEffect,
  useRef,
  type ReactNode,
} from "react";
import { session, api } from "./api";
import type {
  Bootstrap,
  Fee,
  Apartment,
  Invoice,
  Resident,
  Vehicle,
  User,
} from "./types";
import {
  navigation,
  type Page,
  residentStatuses,
  eventTypes,
  feeTypes,
  calculations,
} from "./constants";
import {
  monthNow,
  errorMessage,
  due,
  options,
  money,
  matches,
  num,
  periodName,
  displayDate,
} from "./lib/format";
import {
  type Editor,
  type Option,
  FormDialog,
  ConfirmDialog,
} from "./components/dialogs";
import {
  Search,
  X,
  Pencil,
  Trash2,
  CheckCircle2,
  CircleHelp,
  Building2,
  ShieldCheck,
  Settings2,
  LogOut,
  Menu,
  ChevronRight,
  Plus,
  Wallet,
  LoaderCircle,
  RefreshCw,
  FileText,
  History,
  CarFront,
} from "lucide-react";
import {
  IconButton,
  Button,
  Empty,
  Table,
  MiniStat,
  Badge,
  Modal,
} from "./components/ui";
import { Auth } from "./components/Auth";
import BrandLogo, { BrandMark } from "./BrandLogo";
import { Overview } from "./Overview";
import { MonthPicker } from "./components/MonthPicker";
import { FeeEditor } from "./components/FeeEditor";
import { ResidentEditor } from "./components/ResidentEditor";
import { VehicleTable } from "./components/VehicleTable";
import { MotorbikeIcon } from "./components/MotorbikeIcon";
import { UtilityBilling } from "./UtilityBilling";
import { InternetBilling } from "./InternetBilling";
import { CollectionsWorkspace } from "./CollectionsWorkspace";
import { Donations, DonationForm } from "./Donations";

export default function App() {
  const workspaceVersion = useRef(0);
  const [authenticated, setAuthenticated] = useState(Boolean(session.token())),
    [data, setData] = useState<Bootstrap | null>(null),
    [loading, setLoading] = useState(true),
    [loadError, setLoadError] = useState("");
  const initialPage = () => {
    const p = window.location.hash.slice(1);
    if (p === "donations") return "payments";
    return [...navigation.map((n) => n.id), "account"].includes(p)
      ? (p as Page)
      : "overview";
  };
  const [page, setPage] = useState<Page>(initialPage),
    [period, setPeriod] = useState(monthNow()),
    [search, setSearch] = useState(""),
    [filter, setFilter] = useState("all"),
    [tab, setTab] = useState("invoices"),
    [mobileNav, setMobileNav] = useState(false);
  const [editor, setEditor] = useState<Editor | null>(null),
    [residentEditor, setResidentEditor] = useState<Resident | "new" | null>(
      null,
    ),
    [feeEditor, setFeeEditor] = useState<Fee | "new" | null>(null),
    [detail, setDetail] = useState<Apartment | null>(null),
    [donationRequest, setDonationRequest] = useState<number | true | null>(
      null,
    ),
    [confirmation, setConfirmation] = useState<{
      title: string;
      description: string;
      reasonLabel?: string;
      action: (reason?: string) => Promise<void>;
    } | null>(null),
    [notice, setNotice] = useState<{
      message: string;
      kind: "success" | "error";
    } | null>(null);
  const notify = useCallback(
    (message: string, kind: "success" | "error" = "success") =>
      setNotice({ message, kind }),
    [],
  );
  const resetWorkspace = useCallback(() => {
    // Responses and dialogs from the previous session must not survive sign-out.
    workspaceVersion.current++;
    window.history.replaceState(null, "", window.location.pathname);
    setData(null);
    setLoading(false);
    setLoadError("");
    setPage("overview");
    setPeriod(monthNow());
    setSearch("");
    setFilter("all");
    setTab("invoices");
    setMobileNav(false);
    setEditor(null);
    setResidentEditor(null);
    setFeeEditor(null);
    setDetail(null);
    setDonationRequest(null);
    setConfirmation(null);
    setNotice(null);
  }, []);
  const endSession = useCallback(() => {
    session.clear();
    resetWorkspace();
    setAuthenticated(false);
  }, [resetWorkspace]);
  const startSession = useCallback(() => {
    resetWorkspace();
    window.history.replaceState(
      null,
      "",
      `${window.location.pathname}#overview`,
    );
    setAuthenticated(true);
  }, [resetWorkspace]);
  const version = workspaceVersion.current;
  const isCurrentWorkspace = useCallback(
    () => version === workspaceVersion.current && Boolean(session.token()),
    [version],
  );
  const refresh = useCallback(async () => {
    if (!isCurrentWorkspace()) return;
    const token = session.token();
    if (!token) return;
    const isCurrent = () => isCurrentWorkspace() && token === session.token();
    setLoadError("");
    try {
      const next = await api.bootstrap();
      if (isCurrent()) setData(next);
    } catch (e) {
      if (isCurrent()) setLoadError(errorMessage(e));
      throw e;
    } finally {
      if (isCurrent()) setLoading(false);
    }
  }, [isCurrentWorkspace]);
  useEffect(() => {
    const expired = () => {
      endSession();
      notify("Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.", "error");
    };
    window.addEventListener("bluemoon:session-expired", expired);
    return () =>
      window.removeEventListener("bluemoon:session-expired", expired);
  }, [endSession, notify]);
  useEffect(() => {
    if (authenticated) {
      setLoading(true);
      refresh().catch(() => {});
    } else setLoading(false);
  }, [authenticated, refresh]);
  useEffect(() => {
    if (!notice) return;
    const t = setTimeout(() => setNotice(null), 6500);
    return () => clearTimeout(t);
  }, [notice]);
  useEffect(() => {
    const change = () => {
      if (!session.token()) {
        window.history.replaceState(null, "", window.location.pathname);
        setPage("overview");
        return;
      }
      if (window.location.hash === "#reports") {
        window.history.replaceState(null, "", "#overview");
      }
      if (window.location.hash === "#donations") {
        window.history.replaceState(null, "", "#payments");
      }
      setPage(initialPage());
      setPeriod(monthNow());
      setSearch("");
      setFilter("all");
      setTab("invoices");
    };
    if (
      !session.token() ||
      ["#reports", "#donations"].includes(window.location.hash)
    )
      change();
    window.addEventListener("hashchange", change);
    window.addEventListener("popstate", change);
    return () => {
      window.removeEventListener("hashchange", change);
      window.removeEventListener("popstate", change);
    };
  }, []);
  const saved = useCallback(async () => {
    if (!isCurrentWorkspace()) return;
    try {
      await refresh();
      if (isCurrentWorkspace()) notify("Đã lưu thông tin thành công.");
    } catch (e) {
      if (isCurrentWorkspace())
        notify(
          "Đã ghi nhận dữ liệu. Chưa tải lại được; hãy làm mới trước khi thao tác tiếp.",
          "error",
        );
      throw e;
    }
  }, [refresh, notify, isCurrentWorkspace]);
  const closeEditor = useCallback(() => {
      if (isCurrentWorkspace()) setEditor(null);
    }, [isCurrentWorkspace]),
    closeFeeEditor = useCallback(() => {
      if (isCurrentWorkspace()) setFeeEditor(null);
    }, [isCurrentWorkspace]),
    closeConfirmation = useCallback(() => {
      if (isCurrentWorkspace()) setConfirmation(null);
    }, [isCurrentWorkspace]),
    closeDetail = useCallback(() => {
      if (isCurrentWorkspace()) setDetail(null);
    }, [isCurrentWorkspace]);
  function navigate(next: Page) {
    if (next !== page) setPeriod(monthNow());
    window.history.pushState(null, "", `#${next}`);
    setPage(next);
    setSearch("");
    setFilter("all");
    setTab("invoices");
    setMobileNav(false);
  }
  function logout() {
    // Capture the old token for revocation, then clear the workspace immediately.
    const revocation = api.logout();
    endSession();
    void revocation.catch(() => {});
  }
  const apartmentName = (id: number) =>
    data?.apartments.find((a) => a.id === id)?.code || "—";
  const feeFor = (i: Invoice) => data?.fees.find((f) => f.id === i.feeId);
  const apartmentOptions = (): Option[] =>
    (data?.apartments || []).map((a) => ({
      value: a.id,
      label: `${a.code} · ${a.ownerName}`,
    }));
  function remove(resource: string, id: number, label: string) {
    setConfirmation({
      title:
        resource === "residents"
          ? "Xóa cư dân khỏi danh sách?"
          : resource === "vehicles"
            ? `Xóa ${label}?`
            : `Xóa ${label}?`,
      description:
        resource === "residents"
          ? `${label} sẽ được chuyển khỏi danh sách hiện tại. Hệ thống tự lưu biến động chuyển đi và giữ lịch sử cư trú.`
          : resource === "vehicles"
            ? "Thông tin phương tiện sẽ được xóa. Các hóa đơn và phiếu thu đã lập vẫn được giữ nguyên."
            : "Hệ thống từ chối nếu dữ liệu còn liên kết hoặc đã phát sinh thanh toán.",
      reasonLabel:
        resource === "residents" ? "Lý do / ghi chú chuyển đi" : undefined,
      action: async (reason) => {
        await api.remove(
          resource,
          id,
          resource === "residents" ? { reason } : undefined,
        );
        if (!isCurrentWorkspace()) return;
        setConfirmation(null);
        await saved();
      },
    });
  }
  function editApartment(a: Apartment) {
    setEditor({
      title: `Chỉnh sửa căn hộ ${a.code}`,
      values: { status: a.status, ownerName: a.ownerName, phone: a.phone },
      fields: [
        {
          name: "status",
          label: "Tình trạng",
          type: "select",
          required: true,
          options: [
            { value: "OCCUPIED", label: "Đang sử dụng" },
            { value: "VACANT", label: "Còn trống" },
          ],
        },
        { name: "ownerName", label: "Chủ sở hữu", required: true },
        { name: "phone", label: "Số điện thoại" },
      ],
      submit: (v) =>
        api.save("apartments", a.id, {
          ownerName: v.ownerName,
          phone: v.phone,
          status: v.status,
        }),
    });
  }
  function editResident(resident?: Resident) {
    setResidentEditor(resident ?? "new");
  }
  function editVehicle(v?: Vehicle) {
    setEditor({
      title: v ? "Chỉnh sửa phương tiện" : "Đăng ký phương tiện",
      description: "Xe máy 70.000 ₫/tháng; ô tô 1.200.000 ₫/tháng.",
      values: v
        ? { ...v }
        : {
            apartmentId: "",
            type: "MOTORBIKE",
            plate: "",
            ownerName: "",
            brand: "",
          },
      fields: [
        {
          name: "apartmentId",
          label: "Căn hộ",
          type: "select",
          required: true,
          options: apartmentOptions(),
        },
        {
          name: "type",
          label: "Loại phương tiện",
          type: "select",
          required: true,
          options: [
            { value: "MOTORBIKE", label: "Xe máy" },
            { value: "CAR", label: "Ô tô" },
          ],
        },
        { name: "plate", label: "Biển số", required: true, maxLength: 30 },
        { name: "brand", label: "Hãng xe", maxLength: 80 },
        { name: "ownerName", label: "Chủ xe", maxLength: 120, full: true },
      ],
      submit: (x) =>
        api.save("vehicles", v?.id, {
          apartmentId: Number(x.apartmentId),
          type: x.type,
          plate: x.plate,
          ownerName: x.ownerName,
          brand: x.brand,
        }),
    });
  }
  function editProfile(u: User) {
    setEditor({
      title: "Chỉnh sửa hồ sơ",
      values: { fullName: u.fullName, email: u.email },
      fields: [
        { name: "fullName", label: "Họ và tên", required: true, full: true },
        {
          name: "email",
          label: "Email",
          type: "email",
          required: true,
          full: true,
        },
      ],
      submit: (v) => api.profile(v),
    });
  }
  function changePassword() {
    setEditor({
      title: "Đổi mật khẩu",
      description: "Sử dụng mật khẩu mới có ít nhất 8 ký tự.",
      values: { currentPassword: "", newPassword: "", confirmPassword: "" },
      fields: [
        {
          name: "currentPassword",
          label: "Mật khẩu hiện tại",
          type: "password",
          required: true,
          full: true,
        },
        {
          name: "newPassword",
          label: "Mật khẩu mới",
          type: "password",
          required: true,
          full: true,
        },
        {
          name: "confirmPassword",
          label: "Xác nhận mật khẩu mới",
          type: "password",
          required: true,
          full: true,
        },
      ],
      submit: (v) => {
        if (String(v.newPassword).length < 8)
          return Promise.reject(new Error("Mật khẩu mới cần ít nhất 8 ký tự."));
        if (v.newPassword !== v.confirmPassword)
          return Promise.reject(new Error("Mật khẩu xác nhận chưa khớp."));
        return api.password({
          currentPassword: v.currentPassword,
          newPassword: v.newPassword,
        });
      },
    });
  }
  function toolbar(placeholder: string, select?: ReactNode) {
    return (
      <div className="table-toolbar">
        <div className="search-input">
          <Search size={17} aria-hidden="true" />
          <label className="sr-only" htmlFor="table-search">
            {placeholder}
          </label>
          <input
            id="table-search"
            placeholder={placeholder}
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
          {search && (
            <button aria-label="Xóa tìm kiếm" onClick={() => setSearch("")}>
              <X size={15} />
            </button>
          )}
        </div>
        {select && <div className="toolbar-controls">{select}</div>}
      </div>
    );
  }
  function rowActions(edit: () => void, deleteAction: () => void) {
    return (
      <div className="row-actions">
        <IconButton icon={Pencil} label="Chỉnh sửa" onClick={edit} />
        <IconButton
          icon={Trash2}
          label="Xóa"
          className="delete-action"
          onClick={deleteAction}
        />
      </div>
    );
  }
  const toast = notice && (
    <div
      className={`toast ${notice.kind}`}
      role={notice.kind === "error" ? "alert" : "status"}
    >
      {notice.kind === "success" ? (
        <CheckCircle2 size={20} />
      ) : (
        <CircleHelp size={20} />
      )}
      <span>{notice.message}</span>
      <IconButton
        icon={X}
        label="Đóng thông báo"
        onClick={() => setNotice(null)}
      />
    </div>
  );
  if (!authenticated)
    return (
      <>
        <Auth onAuthenticated={startSession} />
        {toast}
      </>
    );
  const selectedNav = navigation.find((n) => n.id === page),
    title = selectedNav?.label || "Tài khoản";
  const occupied =
    data?.apartments.filter((a) => a.status === "OCCUPIED").length || 0;
  const visibleApartments =
    data?.apartments.filter(
      (a) =>
        matches(search, a.code, a.ownerName, a.phone) &&
        (filter === "all" || a.status === filter || a.apartmentType === filter),
    ) || [];
  const visibleFees =
    data?.fees.filter(
      (f) =>
        f.type !== "CONTRIBUTION" &&
        matches(search, f.name, f.description, f.period) &&
        (filter === "all" || f.type === filter),
    ) || [];

  return (
    <div className="app">
      <a
        className="skip-link"
        href="#main-content"
        onClick={(event) => {
          event.preventDefault();
          document.getElementById("main-content")?.focus();
        }}
      >
        Đến nội dung chính
      </a>
      {mobileNav && (
        <button
          className="nav-scrim"
          aria-label="Đóng điều hướng"
          onClick={() => setMobileNav(false)}
        />
      )}
      <aside className={`sidebar ${mobileNav ? "open" : ""}`}>
        <a
          className="brand"
          href="#overview"
          onClick={(e) => {
            e.preventDefault();
            navigate("overview");
          }}
        >
          <BrandLogo />
        </a>
        <div className="nav-label">KHÔNG GIAN LÀM VIỆC</div>
        <nav aria-label="Điều hướng chính">
          {navigation.map((n) => (
            <button
              key={n.id}
              className={page === n.id ? "active" : ""}
              aria-current={page === n.id ? "page" : undefined}
              onClick={() => navigate(n.id)}
            >
              <n.icon size={20} aria-hidden="true" />
              <span>{n.label}</span>
              {page === n.id && <i />}
            </button>
          ))}
        </nav>
        <div className="sidebar-bottom">
          <button
            className={`account-nav ${page === "account" ? "active" : ""}`}
            onClick={() => navigate("account")}
          >
            <Settings2 size={18} aria-hidden="true" />
            Tài khoản & bảo mật
          </button>
          <div className="sidebar-user">
            <span className="avatar">
              <BrandMark />
            </span>
            <div>
              <strong>{data?.user.fullName || "Người dùng"}</strong>
              <small>
                {data?.user.role === "ADMIN"
                  ? "Quản trị viên"
                  : "Nhân viên quản lý"}
              </small>
            </div>
            <IconButton
              icon={LogOut}
              label="Đăng xuất"
              onClick={() => void logout()}
            />
          </div>
        </div>
      </aside>
      <div className="main-shell">
        <header className="topbar">
          <div className="topbar-left">
            <IconButton
              icon={Menu}
              label="Mở điều hướng"
              className="mobile-menu"
              onClick={() => setMobileNav(!mobileNav)}
              aria-expanded={mobileNav}
            />
            <span className="breadcrumb">Không gian làm việc</span>
            <ChevronRight size={14} aria-hidden="true" />
            <strong>{title}</strong>
          </div>
        </header>
        <main id="main-content" className="main-content" tabIndex={-1}>
          <div className="page-heading">
            <div>
              <div className="eyebrow">QUẢN LÝ CHUNG CƯ</div>
              <h1>{title}</h1>
              {page !== "overview" && (
                <p>
                  {selectedNav?.caption ||
                    "Quản lý hồ sơ cá nhân và bảo mật tài khoản"}
                </p>
              )}
            </div>
            <div className="heading-actions">
              {page === "payments" && (
                <MonthPicker
                  label="Kỳ báo cáo"
                  value={period}
                  onChange={setPeriod}
                />
              )}
              {page === "residents" && (
                <Button icon={Plus} onClick={() => editResident()}>
                  Thêm cư dân
                </Button>
              )}
              {page === "fees" && !["utility", "internet"].includes(tab) && (
                <Button icon={Plus} onClick={() => setFeeEditor("new")}>
                  Tạo khoản thu
                </Button>
              )}
              {page === "vehicles" && (
                <Button icon={Plus} onClick={() => editVehicle()}>
                  Đăng ký xe
                </Button>
              )}
            </div>
          </div>
          {loading ? (
            <div className="loading-state">
              <LoaderCircle className="spin" size={31} />
              <strong>Đang tải không gian làm việc…</strong>
              <p>Đang đồng bộ dữ liệu từ hệ thống.</p>
            </div>
          ) : loadError ? (
            <section className="card">
              <Empty
                title="Chưa tải được dữ liệu"
                description={loadError}
                action={
                  <Button
                    icon={RefreshCw}
                    onClick={() => {
                      setLoading(true);
                      refresh().catch(() => {});
                    }}
                  >
                    Thử lại
                  </Button>
                }
              />
            </section>
          ) : (
            data && (
              <>
                {page === "overview" && (
                  <Overview
                    data={data}
                    period={period}
                    onPeriodChange={setPeriod}
                    onApartment={setDetail}
                  />
                )}
                {page === "apartments" && (
                  <>
                    <div className="mini-stats">
                      <MiniStat
                        label="Tổng số căn hộ"
                        value={num(data.apartments.length)}
                        icon={Building2}
                      />
                      <MiniStat
                        label="Đang sử dụng"
                        value={num(occupied)}
                        icon={CheckCircle2}
                      />
                      <MiniStat
                        label="Còn trống"
                        value={num(data.apartments.length - occupied)}
                        icon={Building2}
                      />
                      <MiniStat
                        label="Tổng diện tích"
                        value={`${num(data.apartments.reduce((s, a) => s + a.area, 0))} m²`}
                        icon={FileText}
                      />
                    </div>
                    <section className="card">
                      {toolbar(
                        "Tìm căn hộ, chủ sở hữu, điện thoại…",
                        <select
                          aria-label="Lọc trạng thái căn hộ"
                          value={filter}
                          onChange={(e) => setFilter(e.target.value)}
                        >
                          <option value="all">Tất cả trạng thái</option>
                          <option value="OCCUPIED">Đang sử dụng</option>
                          <option value="VACANT">Còn trống</option>
                          <option value="STANDARD">Hạng tiêu chuẩn</option>
                          <option value="PRESIDENTIAL">Hạng tổng thống</option>
                        </select>,
                      )}
                      <Table
                        rows={visibleApartments}
                        columns={[
                          {
                            key: "code",
                            title: "Căn hộ",
                            render: (a) => (
                              <button
                                className="cell-link"
                                onClick={() => setDetail(a)}
                              >
                                <span className="table-icon neutral">
                                  <Building2 size={18} aria-hidden="true" />
                                </span>
                                <div>
                                  <strong>{a.code}</strong>
                                  <small>
                                    Tầng {a.floor} ·{" "}
                                    {a.apartmentType === "PRESIDENTIAL"
                                      ? "Tổng thống"
                                      : "Tiêu chuẩn"}
                                  </small>
                                </div>
                              </button>
                            ),
                          },
                          {
                            key: "owner",
                            title: "Chủ sở hữu",
                            render: (a) => (
                              <div>
                                <strong>{a.ownerName}</strong>
                                <small>
                                  {a.phone || "Chưa có số điện thoại"}
                                </small>
                              </div>
                            ),
                          },
                          {
                            key: "area",
                            title: "Diện tích",
                            render: (a) => `${num(a.area)} m²`,
                          },
                          {
                            key: "residents",
                            title: "Cư dân",
                            render: (a) =>
                              `${data.residents.filter((r) => r.apartmentId === a.id).length} người`,
                          },
                          {
                            key: "status",
                            title: "Tình trạng",
                            render: (a) => (
                              <Badge
                                tone={
                                  a.status === "OCCUPIED" ? "green" : "neutral"
                                }
                              >
                                {a.status === "OCCUPIED"
                                  ? "Đang sử dụng"
                                  : "Còn trống"}
                              </Badge>
                            ),
                          },
                          {
                            key: "actions",
                            title: "Thao tác",
                            className: "actions-cell",
                            render: (a) => (
                              <div className="row-actions">
                                <IconButton
                                  icon={Pencil}
                                  label="Chỉnh sửa"
                                  onClick={() => editApartment(a)}
                                />
                              </div>
                            ),
                          },
                        ]}
                        emptyTitle="Không tìm thấy căn hộ"
                        emptyDescription="Thử thay đổi từ khóa hoặc bộ lọc."
                      />
                    </section>
                  </>
                )}

                {page === "residents" && (
                  <>
                    <div className="tabs">
                      <button
                        className={tab !== "events" ? "active" : ""}
                        onClick={() => {
                          setTab("residents");
                          setSearch("");
                        }}
                      >
                        Danh sách cư dân <span>{data.residents.length}</span>
                      </button>
                      <button
                        className={tab === "events" ? "active" : ""}
                        onClick={() => {
                          setTab("events");
                          setSearch("");
                        }}
                      >
                        <History size={16} aria-hidden="true" />
                        Biến động cư trú{" "}
                        <span>{data.residencyEvents.length}</span>
                      </button>
                    </div>
                    <section className="card">
                      {tab !== "events" ? (
                        <>
                          {toolbar(
                            "Tìm tên cư dân, căn hộ, CCCD, điện thoại…",
                            <select
                              aria-label="Lọc tình trạng cư trú"
                              value={filter}
                              onChange={(e) => setFilter(e.target.value)}
                            >
                              <option value="all">Tất cả cư dân</option>
                              {options(residentStatuses).map((o) => (
                                <option key={o.value} value={o.value}>
                                  {o.label}
                                </option>
                              ))}
                            </select>,
                          )}
                          <Table
                            rows={data.residents.filter(
                              (r) =>
                                matches(
                                  search,
                                  r.fullName,
                                  apartmentName(r.apartmentId),
                                  r.identityNumber,
                                  r.phone,
                                  r.hometown,
                                ) &&
                                (filter === "all" || r.status === filter),
                            )}
                            columns={[
                              {
                                key: "name",
                                title: "Cư dân",
                                render: (r) => (
                                  <div className="cell-with-icon">
                                    <span className="person-avatar">
                                      {r.fullName.slice(0, 1)}
                                    </span>
                                    <div>
                                      <strong>{r.fullName}</strong>
                                      <small>
                                        {r.identityNumber || "Chưa có giấy tờ"}
                                      </small>
                                    </div>
                                  </div>
                                ),
                              },
                              {
                                key: "apartment",
                                title: "Căn hộ",
                                render: (r) => (
                                  <span className="apartment-chip">
                                    {apartmentName(r.apartmentId)}
                                  </span>
                                ),
                              },
                              {
                                key: "dob",
                                title: "Ngày sinh",
                                render: (r) => displayDate(r.dateOfBirth),
                              },
                              {
                                key: "phone",
                                title: "Điện thoại",
                                render: (r) => r.phone || "—",
                              },
                              {
                                key: "relationship",
                                title: "Quan hệ",
                                render: (r) =>
                                  r.isHouseholder ? (
                                    <Badge tone="blue">Chủ hộ</Badge>
                                  ) : (
                                    r.relationship
                                  ),
                              },
                              {
                                key: "hometown",
                                title: "Quê quán",
                                className: "address-cell",
                                render: (r) => r.hometown || "—",
                              },
                              {
                                key: "status",
                                title: "Cư trú",
                                render: (r) => (
                                  <Badge
                                    tone={
                                      r.status === "PERMANENT"
                                        ? "green"
                                        : "blue"
                                    }
                                  >
                                    {residentStatuses[r.status]}
                                  </Badge>
                                ),
                              },
                              {
                                key: "actions",
                                title: "Thao tác",
                                className: "actions-cell",
                                render: (r) =>
                                  rowActions(
                                    () => editResident(r),
                                    () =>
                                      remove(
                                        "residents",
                                        r.id,
                                        `${r.fullName} · căn ${apartmentName(r.apartmentId)}`,
                                      ),
                                  ),
                              },
                            ]}
                            emptyTitle="Không tìm thấy cư dân"
                          />
                        </>
                      ) : (
                        <>
                          {toolbar(
                            "Tìm cư dân, căn hộ, loại biến động, ghi chú…",
                            undefined,
                          )}
                          <Table
                            rows={[...data.residencyEvents]
                              .filter((e) =>
                                matches(
                                  search,
                                  e.residentName,
                                  e.apartmentCode,
                                  eventTypes[e.type],
                                  e.reason,
                                ),
                              )
                              .sort((a, b) =>
                                b.occurredOn.localeCompare(a.occurredOn),
                              )}
                            columns={[
                              {
                                key: "resident",
                                title: "Cư dân",
                                render: (e) => (
                                  <strong>{e.residentName}</strong>
                                ),
                              },
                              {
                                key: "type",
                                title: "Loại biến động",
                                render: (e) => (
                                  <Badge
                                    tone={
                                      e.type === "MOVE_IN" ? "green" : "orange"
                                    }
                                  >
                                    {eventTypes[e.type]}
                                  </Badge>
                                ),
                              },
                              {
                                key: "apartment",
                                title: "Căn hộ",
                                render: (e) => (
                                  <span className="apartment-chip">
                                    {e.apartmentCode}
                                  </span>
                                ),
                              },
                              {
                                key: "date",
                                title: "Ngày diễn ra",
                                render: (e) => displayDate(e.occurredOn),
                              },
                              {
                                key: "reason",
                                title: "Lý do / ghi chú",
                                className: "address-cell",
                                render: (e) => e.reason || "—",
                              },
                            ]}
                            emptyTitle="Chưa có biến động cư trú"
                          />
                        </>
                      )}
                    </section>
                  </>
                )}

                {page === "fees" && (
                  <>
                    <div className="tabs" aria-label="Các mục khoản thu">
                      {[
                        ["invoices", "Danh sách khoản thu"],
                        ["utility", "Điện / nước"],
                        ["internet", "Internet"],
                      ].map(([value, label]) => (
                        <button
                          key={value}
                          className={tab === value ? "active" : ""}
                          onClick={() => {
                            setTab(value);
                            setSearch("");
                            setFilter("all");
                          }}
                        >
                          {label}
                        </button>
                      ))}
                    </div>
                    {tab === "utility" ? (
                      <UtilityBilling
                        apartments={data.apartments}
                        period={period}
                        fees={data.fees}
                        onPublished={saved}
                      />
                    ) : tab === "internet" ? (
                      <InternetBilling
                        apartments={data.apartments}
                        period={period}
                        fees={data.fees}
                        onPublished={saved}
                      />
                    ) : (
                      <>
                        <section className="card">
                          {toolbar(
                            "Tìm khoản thu, kỳ áp dụng, mô tả…",
                            <select
                              aria-label="Lọc nhóm khoản thu"
                              value={filter}
                              onChange={(e) => setFilter(e.target.value)}
                            >
                              <option value="all">Tất cả nhóm thu</option>
                              {options(feeTypes)
                                .filter(
                                  (option) => option.value !== "CONTRIBUTION",
                                )
                                .map((o) => (
                                  <option key={o.value} value={o.value}>
                                    {o.label}
                                  </option>
                                ))}
                            </select>,
                          )}
                          <Table
                            rows={visibleFees}
                            columns={[
                              {
                                key: "name",
                                title: "Khoản thu",
                                render: (f) => (
                                  <div className="cell-with-icon">
                                    <span className="table-icon neutral">
                                      <Wallet size={18} aria-hidden="true" />
                                    </span>
                                    <div>
                                      <strong>{f.name}</strong>
                                      <small>{feeTypes[f.type]}</small>
                                    </div>
                                  </div>
                                ),
                              },
                              {
                                key: "period",
                                title: "Kỳ áp dụng",
                                render: (f) => (
                                  <div>
                                    {periodName(f.period)}
                                    <small>Hạn {displayDate(f.dueDate)}</small>
                                  </div>
                                ),
                              },
                              {
                                key: "calculation",
                                title: "Cách tính",
                                render: (f) => (
                                  <div>
                                    {calculations[f.calculation]}
                                    <small>
                                      {f.calculation === "VEHICLE"
                                        ? "70.000 ₫ xe máy · 1.200.000 ₫ ô tô"
                                        : f.calculation === "MANUAL"
                                          ? "Hóa đơn theo cách nhập tiền cũ"
                                          : f.calculation === "METERED"
                                            ? "Đã chốt chỉ số công tơ"
                                            : f.calculation === "SUBSCRIPTION"
                                              ? "Theo đăng ký gói cước"
                                              : money(f.unitPrice)}
                                    </small>
                                  </div>
                                ),
                              },
                              {
                                key: "mandatory",
                                title: "Tính chất",
                                render: (f) => (
                                  <Badge
                                    tone={f.mandatory ? "neutral" : "blue"}
                                  >
                                    {f.mandatory ? "Bắt buộc" : "Tự nguyện"}
                                  </Badge>
                                ),
                              },
                              {
                                key: "actions",
                                title: "Thao tác",
                                className: "actions-cell",
                                render: (f) => {
                                  const generated = [
                                    "METERED",
                                    "SUBSCRIPTION",
                                  ].includes(f.calculation);
                                  const locked =
                                    generated ||
                                    data.invoices.some(
                                      (i) =>
                                        i.feeId === f.id && i.paidAmount > 0,
                                    );
                                  return (
                                    <div className="row-actions">
                                      <IconButton
                                        icon={Pencil}
                                        label={
                                          generated
                                            ? "Khoản thu đã chốt, không thể sửa"
                                            : locked
                                              ? "Đã có thanh toán, không thể sửa"
                                              : "Chỉnh sửa khoản thu"
                                        }
                                        disabled={locked}
                                        onClick={() => setFeeEditor(f)}
                                      />
                                      <IconButton
                                        icon={Trash2}
                                        label={
                                          generated
                                            ? "Khoản thu đã chốt, không thể xóa"
                                            : locked
                                              ? "Đã có thanh toán, không thể xóa"
                                              : "Xóa khoản thu và hóa đơn chưa thu"
                                        }
                                        disabled={locked}
                                        className="delete-action"
                                        onClick={() =>
                                          remove(
                                            "fees",
                                            f.id,
                                            "khoản thu và các hóa đơn liên quan",
                                          )
                                        }
                                      />
                                    </div>
                                  );
                                },
                              },
                            ]}
                            emptyTitle="Chưa có khoản thu phù hợp"
                            emptyDescription="Tạo khoản thu để cấu hình đơn giá và lập hóa đơn cho căn hộ."
                          />
                        </section>
                      </>
                    )}
                  </>
                )}

                {page === "payments" && (
                  <>
                    <CollectionsWorkspace
                      data={data}
                      period={period}
                      onSaved={refresh}
                      onNotice={notify}
                    />
                    <section
                      className="collections-donations"
                      aria-labelledby="collections-donations-title"
                    >
                      <h2 id="collections-donations-title">
                        Quyên góp tự nguyện
                      </h2>
                      <Donations
                        data={data}
                        onCollect={(campaignId) =>
                          setDonationRequest(campaignId ?? true)
                        }
                        onSaved={refresh}
                        onNotice={notify}
                      />
                    </section>
                  </>
                )}

                {page === "vehicles" && (
                  <>
                    <div className="mini-stats">
                      <MiniStat
                        label="Đang đăng ký"
                        value={num(data.vehicles.length)}
                        icon={CarFront}
                      />
                      <MiniStat
                        label="Ô tô đang đăng ký"
                        value={num(
                          data.vehicles.filter((v) => v.type === "CAR").length,
                        )}
                        icon={CarFront}
                      />
                      <MiniStat
                        label="Xe máy đang đăng ký"
                        value={num(
                          data.vehicles.filter((v) => v.type === "MOTORBIKE")
                            .length,
                        )}
                        icon={MotorbikeIcon}
                      />
                      <MiniStat
                        label="Phí dự kiến / tháng"
                        value={money(
                          data.vehicles.reduce(
                            (s, v) => s + (v.type === "CAR" ? 1200000 : 70000),
                            0,
                          ),
                        )}
                        icon={Wallet}
                      />
                    </div>
                    <section className="card">
                      {toolbar(
                        "Tìm biển số, chủ xe, hãng xe, căn hộ…",
                        <select
                          aria-label="Lọc phương tiện"
                          value={filter}
                          onChange={(e) => setFilter(e.target.value)}
                        >
                          <option value="all">Tất cả phương tiện</option>
                          <option value="CAR">Ô tô</option>
                          <option value="MOTORBIKE">Xe máy</option>
                        </select>,
                      )}
                      <VehicleTable
                        vehicles={data.vehicles.filter(
                          (vehicle) =>
                            matches(
                              search,
                              vehicle.plate,
                              vehicle.ownerName,
                              vehicle.brand,
                              apartmentName(vehicle.apartmentId),
                            ) &&
                            (filter === "all" || vehicle.type === filter),
                        )}
                        apartmentName={apartmentName}
                        onEdit={editVehicle}
                        onDelete={(vehicle) =>
                          remove(
                            "vehicles",
                            vehicle.id,
                            `phương tiện ${vehicle.plate}`,
                          )
                        }
                      />
                    </section>
                  </>
                )}

                {page === "account" && (
                  <div className="account-layout">
                    <section className="card profile-card">
                      <span className="profile-avatar">
                        <BrandMark />
                      </span>
                      <h2>{data.user.fullName}</h2>
                      <p>@{data.user.username}</p>
                      <Badge tone="blue">
                        {data.user.role === "ADMIN"
                          ? "Quản trị viên"
                          : "Nhân viên quản lý"}
                      </Badge>
                      <div className="profile-community">
                        <Building2 size={17} aria-hidden="true" />
                        Chung cư BlueMoon
                      </div>
                    </section>
                    <div>
                      <section className="card account-card">
                        <div className="card-header">
                          <div>
                            <h2>Thông tin cá nhân</h2>
                            <p>
                              Hồ sơ dùng trong công việc và chứng từ thu phí
                            </p>
                          </div>
                          <Button
                            kind="secondary"
                            icon={Pencil}
                            onClick={() => editProfile(data.user)}
                          >
                            Chỉnh sửa
                          </Button>
                        </div>
                        <dl className="profile-details">
                          <div>
                            <dt>Họ và tên</dt>
                            <dd>{data.user.fullName}</dd>
                          </div>
                          <div>
                            <dt>Tên đăng nhập</dt>
                            <dd>{data.user.username}</dd>
                          </div>
                          <div>
                            <dt>Email</dt>
                            <dd>{data.user.email || "Chưa cập nhật"}</dd>
                          </div>
                          <div>
                            <dt>Vai trò</dt>
                            <dd>
                              {data.user.role === "ADMIN"
                                ? "Quản trị viên"
                                : "Nhân viên quản lý"}
                            </dd>
                          </div>
                        </dl>
                      </section>
                      <section className="card account-card">
                        <div className="card-header">
                          <div>
                            <h2>Bảo mật tài khoản</h2>
                            <p>Cập nhật mật khẩu để bảo vệ phiên làm việc</p>
                          </div>
                          <Button
                            kind="secondary"
                            icon={ShieldCheck}
                            onClick={changePassword}
                          >
                            Đổi mật khẩu
                          </Button>
                        </div>
                      </section>
                      <Button
                        kind="ghost"
                        icon={LogOut}
                        onClick={() => void logout()}
                      >
                        Đăng xuất khỏi hệ thống
                      </Button>
                    </div>
                  </div>
                )}
              </>
            )
          )}
          <footer className="app-footer">
            <span>© {new Date().getFullYear()} BlueMoon</span>
            <span>Quản lý minh bạch. Cộng đồng an tâm.</span>
          </footer>
        </main>
      </div>
      {residentEditor && data && (
        <ResidentEditor
          resident={residentEditor === "new" ? undefined : residentEditor}
          apartments={data.apartments}
          onClose={() => {
            if (isCurrentWorkspace()) setResidentEditor(null);
          }}
          onSaved={saved}
        />
      )}
      {donationRequest !== null && data && (
        <DonationForm
          data={data}
          initialCampaignId={
            donationRequest === true ? undefined : donationRequest
          }
          onClose={() => {
            if (isCurrentWorkspace()) setDonationRequest(null);
          }}
          onSaved={async () => {
            if (!isCurrentWorkspace()) return;
            setDonationRequest(null);
            notify("Đã ghi nhận quyên góp.");
            await refresh();
          }}
        />
      )}
      {editor && (
        <FormDialog editor={editor} onClose={closeEditor} onSaved={saved} />
      )}{" "}
      {feeEditor && (
        <FeeEditor
          fee={feeEditor === "new" ? undefined : feeEditor}
          period={period}
          onClose={closeFeeEditor}
          onSaved={saved}
        />
      )}{" "}
      {confirmation && (
        <ConfirmDialog
          title={confirmation.title}
          description={confirmation.description}
          reasonLabel={confirmation.reasonLabel}
          onClose={closeConfirmation}
          onConfirm={confirmation.action}
        />
      )}
      {detail && data && (
        <Modal
          title={`Căn hộ ${detail.code}`}
          description={`Tầng ${detail.floor} · ${num(detail.area)} m² · ${detail.apartmentType === "PRESIDENTIAL" ? "Hạng tổng thống" : "Tiêu chuẩn"}`}
          onClose={closeDetail}
          wide
        >
          <div className="form-body">
            <div className="detail-summary">
              <div>
                <small>Chủ sở hữu</small>
                <strong>{detail.ownerName}</strong>
              </div>
              <div>
                <small>Điện thoại</small>
                <strong>{detail.phone || "—"}</strong>
              </div>
              <div>
                <small>Tình trạng</small>
                <Badge
                  tone={detail.status === "OCCUPIED" ? "green" : "neutral"}
                >
                  {detail.status === "OCCUPIED" ? "Đang sử dụng" : "Còn trống"}
                </Badge>
              </div>
            </div>
            <h3 className="detail-heading">Cư dân hiện tại</h3>
            <div className="detail-residents">
              {data.residents
                .filter((r) => r.apartmentId === detail.id)
                .map((r) => (
                  <div key={r.id}>
                    <span className="person-avatar">
                      {r.fullName.slice(0, 1)}
                    </span>
                    <div>
                      <strong>{r.fullName}</strong>
                      <small>
                        {r.isHouseholder ? "Chủ hộ" : r.relationship} ·{" "}
                        {r.phone || "Chưa có điện thoại"}
                      </small>
                    </div>
                  </div>
                ))}
            </div>
            <h3 className="detail-heading">Phương tiện đang đăng ký</h3>
            <p className="body-copy">
              {data.vehicles
                .filter((v) => v.apartmentId === detail.id)
                .map(
                  (v) => `${v.plate} (${v.type === "CAR" ? "Ô tô" : "Xe máy"})`,
                )
                .join(", ") || "Chưa đăng ký phương tiện."}
            </p>
            <h3 className="detail-heading">Công nợ hiện tại</h3>
            <div className="detail-total">
              <span>Công nợ bắt buộc qua các kỳ</span>
              <strong>
                {money(
                  data.invoices
                    .filter(
                      (i) =>
                        i.apartmentId === detail.id && feeFor(i)?.mandatory,
                    )
                    .reduce((s, i) => s + due(i), 0),
                )}
              </strong>
            </div>
          </div>
          <footer className="dialog-footer">
            <Button kind="secondary" onClick={closeDetail}>
              Đóng
            </Button>
            <Button
              icon={Pencil}
              onClick={() => {
                setDetail(null);
                editApartment(detail);
              }}
            >
              Chỉnh sửa căn hộ
            </Button>
          </footer>
        </Modal>
      )}
      {toast}
    </div>
  );
}
