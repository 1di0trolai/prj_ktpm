/* Cung cấp danh sách lựa chọn có tìm kiếm và điều khiển bằng bàn phím. */
import {
  useEffect,
  useLayoutEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent,
} from "react";
import { Check, ChevronDown, X } from "lucide-react";

export type SelectOption = { value: string; label: string };
const searchable = (text: string) =>
  text
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .replace(/đ/gi, "d")
    .toLocaleLowerCase("vi");

export function SearchSelect({
  id,
  value,
  options,
  onChange,
  required = false,
  disabled = false,
  describedBy,
  allowCustom = false,
  maxLength = 120,
}: {
  id: string;
  value: string;
  options: SelectOption[];
  onChange: (value: string) => void;
  required?: boolean;
  disabled?: boolean;
  describedBy?: string;
  allowCustom?: boolean;
  maxLength?: number;
}) {
  const [open, setOpen] = useState(false),
    [query, setQuery] = useState(""),
    [dirty, setDirty] = useState(false),
    [highlighted, setHighlighted] = useState(0),
    [position, setPosition] = useState<CSSProperties>({}),
    root = useRef<HTMLDivElement>(null),
    menu = useRef<HTMLDivElement>(null),
    input = useRef<HTMLInputElement>(null),
    expanded = useRef(false),
    menuPointerDown = useRef(false),
    listId = useId();
  const selected =
    options.find((option) => option.value === value)?.label ?? value;
  const filtered = useMemo(
    () =>
      options.filter((option) =>
        searchable(option.label).includes(searchable(query)),
      ),
    [options, query],
  );
  const customValue =
    allowCustom &&
    query.trim() &&
    !options.some(
      (option) => searchable(option.label) === searchable(query.trim()),
    )
      ? query.trim()
      : "";
  const choices = customValue
    ? [...filtered, { value: customValue, label: `Dùng: ${customValue}` }]
    : filtered;
  function show() {
    expanded.current = true;
    setQuery("");
    setDirty(false);
    setHighlighted(
      Math.max(
        0,
        options.findIndex((option) => option.value === value),
      ),
    );
    setOpen(true);
  }
  function choose(next: string) {
    input.current?.setCustomValidity(
      required && !next ? "Vui lòng nhập hoặc chọn một giá trị." : "",
    );
    if (next !== value) onChange(next);
    expanded.current = false;
    setOpen(false);
    setQuery("");
    setDirty(false);
  }
  function close(commitCustom = false) {
    if (!expanded.current) return;
    if (commitCustom && allowCustom && dirty) {
      const exact = options.find(
        (option) => searchable(option.label) === searchable(query.trim()),
      );
      choose(exact?.value ?? query.trim());
    } else {
      expanded.current = false;
      setOpen(false);
      setQuery("");
      setDirty(false);
    }
  }
  useEffect(() => {
    input.current?.setCustomValidity(
      required && !value ? "Vui lòng nhập hoặc chọn một giá trị." : "",
    );
  }, [required, value]);
  useEffect(() => {
    if (!open) {
      menuPointerDown.current = false;
      return;
    }
    function pointerDown(event: PointerEvent) {
      const target = event.target as Node;
      menuPointerDown.current = Boolean(menu.current?.contains(target));
      if (!root.current?.contains(target)) close(true);
    }
    function pointerEnd(event: PointerEvent) {
      const restoreFocus = menuPointerDown.current;
      menuPointerDown.current = false;
      // Leave the native scrollbar/touch gesture alone; restore keyboard focus
      // only after a mouse or pen interaction has finished.
      if (
        restoreFocus &&
        event.type === "pointerup" &&
        event.pointerType !== "touch"
      )
        input.current?.focus({ preventScroll: true });
    }
    function focusIn(event: FocusEvent) {
      if (
        !menuPointerDown.current &&
        !root.current?.contains(event.target as Node)
      )
        close(true);
    }
    document.addEventListener("pointerdown", pointerDown, true);
    document.addEventListener("pointerup", pointerEnd, true);
    document.addEventListener("pointercancel", pointerEnd, true);
    document.addEventListener("focusin", focusIn, true);
    return () => {
      document.removeEventListener("pointerdown", pointerDown, true);
      document.removeEventListener("pointerup", pointerEnd, true);
      document.removeEventListener("pointercancel", pointerEnd, true);
      document.removeEventListener("focusin", focusIn, true);
    };
  }, [open, close]);
  useLayoutEffect(() => {
    if (!open) return;
    function place() {
      if (!input.current) return;
      const rect = input.current.getBoundingClientRect(),
        dialog = input.current.closest("dialog")?.getBoundingClientRect(),
        top = Math.max(8, dialog ? dialog.top + 8 : 8),
        bottom = Math.min(
          window.innerHeight - 8,
          dialog ? dialog.bottom - 8 : window.innerHeight - 8,
        ),
        below = bottom - rect.bottom - 6,
        above = rect.top - top - 6,
        up = below < 160 && above > below;
      setPosition({
        position: "fixed",
        left: rect.left,
        width: rect.width,
        maxHeight: Math.max(40, Math.min(208, up ? above : below)),
        ...(up
          ? { bottom: window.innerHeight - rect.top + 6 }
          : { top: rect.bottom + 6 }),
      });
    }
    place();
    window.addEventListener("resize", place);
    window.addEventListener("scroll", place, true);
    return () => {
      window.removeEventListener("resize", place);
      window.removeEventListener("scroll", place, true);
    };
  }, [open]);
  useEffect(() => {
    if (open)
      document
        .getElementById(`${listId}-${highlighted}`)
        ?.scrollIntoView({ block: "nearest" });
  }, [open, highlighted, listId]);
  function keyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === "Escape" && open) {
      event.preventDefault();
      event.stopPropagation();
      close();
    } else if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      if (!open) show();
      else
        setHighlighted((index) =>
          Math.max(
            0,
            Math.min(
              choices.length - 1,
              index + (event.key === "ArrowDown" ? 1 : -1),
            ),
          ),
        );
    } else if (event.key === "Enter" && open) {
      event.preventDefault();
      if (choices[highlighted]) choose(choices[highlighted].value);
      else close(true);
    } else if (event.key === "Tab" && open) close(true);
  }
  return (
    <div
      ref={root}
      className={`search-select ${allowCustom && value ? "has-clear" : ""}`}
    >
      <input
        ref={input}
        id={id}
        role="combobox"
        aria-expanded={open}
        aria-controls={listId}
        aria-autocomplete="list"
        aria-required={required}
        aria-describedby={describedBy}
        aria-activedescendant={
          open && choices[highlighted] ? `${listId}-${highlighted}` : undefined
        }
        value={open ? query : selected}
        placeholder={open ? selected || "Tìm kiếm…" : ""}
        disabled={disabled}
        required={required && !value}
        maxLength={maxLength}
        autoComplete="off"
        spellCheck={false}
        onFocus={() => {
          if (!expanded.current) show();
        }}
        onClick={() => {
          if (!open) show();
        }}
        onBlur={(event) => {
          if (
            menuPointerDown.current ||
            root.current?.contains(event.relatedTarget as Node)
          )
            return;
          close(true);
        }}
        onKeyDown={keyDown}
        onChange={(event) => {
          setQuery(event.target.value);
          setDirty(true);
          setHighlighted(0);
          expanded.current = true;
          setOpen(true);
          if (allowCustom)
            input.current?.setCustomValidity(
              required && !event.target.value.trim() && !value
                ? "Vui lòng nhập hoặc chọn một giá trị."
                : "",
            );
        }}
      />
      {allowCustom && value && (
        <button
          type="button"
          className="search-select-clear"
          tabIndex={-1}
          disabled={disabled}
          aria-label="Xóa giá trị"
          onMouseDown={(event) => event.preventDefault()}
          onClick={() => choose("")}
        >
          <X size={14} aria-hidden="true" />
        </button>
      )}
      <button
        type="button"
        className="search-select-arrow"
        tabIndex={-1}
        disabled={disabled}
        aria-label={open ? "Đóng danh sách" : "Mở danh sách"}
        onMouseDown={(event) => event.preventDefault()}
        onClick={() => {
          if (open) close(true);
          else {
            input.current?.focus();
            show();
          }
        }}
      >
        <ChevronDown size={16} aria-hidden="true" />
      </button>
      {open && (
        <div
          ref={menu}
          id={listId}
          role="listbox"
          aria-labelledby={id}
          className="search-select-menu"
          style={position}
        >
          {choices.length ? (
            choices.map((option, index) => (
              <div
                key={option.value}
                id={`${listId}-${index}`}
                role="option"
                aria-selected={option.value === value}
                className={`search-select-option ${index === highlighted ? "highlighted" : ""}`}
                onMouseDown={(event) => event.preventDefault()}
                onMouseMove={() => setHighlighted(index)}
                onClick={() => choose(option.value)}
              >
                <span>{option.label}</span>
                {option.value === value && (
                  <Check size={14} aria-hidden="true" />
                )}
              </div>
            ))
          ) : (
            <div className="search-select-empty" role="status">
              {allowCustom
                ? "Nhập địa danh theo giấy tờ."
                : "Không có kết quả phù hợp."}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
