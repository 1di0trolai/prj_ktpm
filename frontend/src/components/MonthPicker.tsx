/* Cung cấp bộ chọn kỳ theo năm và tháng với hỗ trợ bàn phím. */
import {
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
} from "react";
import {
  CalendarDays,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
} from "lucide-react";
import { monthNow, periodName } from "../lib/format";

interface Props {
  id?: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  disabled?: boolean;
  required?: boolean;
  min?: string;
  max?: string;
}

export function MonthPicker({
  id,
  label,
  value,
  onChange,
  disabled = false,
  min = "2000-01",
  max = "2200-12",
}: Props) {
  const generated = useId();
  const controlId = id ?? `${generated}-month`;
  const selected = /^\d{4}-(0[1-9]|1[0-2])$/.test(value) ? value : monthNow();
  const selectedYear = Math.max(
    Number(min.slice(0, 4)),
    Math.min(Number(max.slice(0, 4)), Number(selected.slice(0, 4))),
  );
  const [open, setOpen] = useState(false);
  const [year, setYear] = useState(selectedYear);
  const [position, setPosition] = useState<CSSProperties>({});
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const months = useRef<(HTMLButtonElement | null)[]>([]);
  const monthValue = (month: number) =>
    `${year}-${String(month).padStart(2, "0")}`;
  const enabled = (month: number) =>
    monthValue(month) >= min && monthValue(month) <= max;
  function close(focus = false) {
    setOpen(false);
    if (focus) trigger.current?.focus({ preventScroll: true });
  }
  function choose(month: number) {
    if (!enabled(month)) return;
    onChange(monthValue(month));
    close(true);
  }
  useEffect(() => {
    if (disabled) setOpen(false);
  }, [disabled]);
  useEffect(() => {
    if (!open) return;
    function outside(event: Event) {
      if (!root.current?.contains(event.target as Node)) close();
    }
    document.addEventListener("pointerdown", outside, true);
    document.addEventListener("focusin", outside, true);
    const selectedMonth = Number(selected.slice(5)) - 1;
    (months.current[selectedMonth]?.disabled
      ? months.current.find((button) => button && !button.disabled)
      : months.current[selectedMonth]
    )?.focus();
    return () => {
      document.removeEventListener("pointerdown", outside, true);
      document.removeEventListener("focusin", outside, true);
    };
  }, [open]);
  useLayoutEffect(() => {
    if (!open) return;
    function place() {
      if (!trigger.current) return;
      const rect = trigger.current.getBoundingClientRect();
      const width = Math.min(280, window.innerWidth - 16);
      const up = window.innerHeight - rect.bottom < 260 && rect.top > 260;
      setPosition({
        position: "fixed",
        width,
        left: Math.max(8, Math.min(rect.left, window.innerWidth - width - 8)),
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
  return (
    <div
      className="month-picker"
      ref={root}
      onKeyDown={(event) => {
        if (event.key === "Escape" && open) {
          event.preventDefault();
          event.stopPropagation();
          close(true);
        }
      }}
    >
      <button
        id={controlId}
        ref={trigger}
        className="month-picker-trigger"
        type="button"
        aria-label={label}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-controls={open ? `${generated}-popup` : undefined}
        disabled={disabled}
        onClick={() => {
          if (open) close();
          else {
            setYear(selectedYear);
            setOpen(true);
          }
        }}
      >
        <CalendarDays size={17} aria-hidden="true" />
        <span>{periodName(selected)}</span>
        <ChevronDown size={15} aria-hidden="true" />
      </button>
      {open && (
        <div
          id={`${generated}-popup`}
          className="month-picker-popup"
          role="dialog"
          aria-label={`Chọn kỳ · ${label}`}
          style={position}
        >
          <div className="month-picker-year">
            <button
              type="button"
              aria-label="Năm trước"
              disabled={year <= Number(min.slice(0, 4))}
              onClick={() => setYear(year - 1)}
            >
              <ChevronLeft size={17} aria-hidden="true" />
            </button>
            <strong aria-live="polite">{year}</strong>
            <button
              type="button"
              aria-label="Năm sau"
              disabled={year >= Number(max.slice(0, 4))}
              onClick={() => setYear(year + 1)}
            >
              <ChevronRight size={17} aria-hidden="true" />
            </button>
          </div>
          <div
            className="month-picker-grid"
            role="group"
            aria-label={`Các kỳ năm ${year}`}
          >
            {Array.from({ length: 12 }, (_, index) => (
              <button
                key={index}
                ref={(element) => {
                  months.current[index] = element;
                }}
                type="button"
                aria-pressed={selected === monthValue(index + 1)}
                disabled={!enabled(index + 1)}
                onClick={() => choose(index + 1)}
                onKeyDown={(event) => {
                  const shift = {
                    ArrowLeft: -1,
                    ArrowRight: 1,
                    ArrowUp: -3,
                    ArrowDown: 3,
                  }[event.key];
                  if (
                    shift !== undefined ||
                    event.key === "Home" ||
                    event.key === "End"
                  ) {
                    event.preventDefault();
                    let target =
                      event.key === "Home"
                        ? 0
                        : event.key === "End"
                          ? 11
                          : Math.max(0, Math.min(11, index + (shift ?? 0)));
                    const direction =
                      (shift !== undefined && shift < 0) || event.key === "End"
                        ? -1
                        : 1;
                    while (
                      target >= 0 &&
                      target < 12 &&
                      months.current[target]?.disabled
                    )
                      target += direction;
                    months.current[target]?.focus();
                  }
                }}
              >
                Kỳ {index + 1}
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
