/* Vẽ biểu tượng mặt trăng và nhãn hiệu BlueMoon dùng chung trong giao diện. */
import { useId } from "react";

export function BrandMark() {
  const gradient = `moon-${useId().replace(/:/g, "")}`;
  return (
    <svg
      className="brand-logo-mark"
      viewBox="0 0 96 96"
      fill="none"
      aria-hidden="true"
    >
      <defs>
        <linearGradient
          id={gradient}
          x1="22"
          y1="10"
          x2="79"
          y2="85"
          gradientUnits="userSpaceOnUse"
        >
          <stop stopColor="#fff" />
          <stop offset=".48" stopColor="var(--brand-moon-mid, #e8f7ff)" />
          <stop offset="1" stopColor="var(--brand-moon-end, #a1ddec)" />
        </linearGradient>
      </defs>
      <path
        d="M65.2 8.8C42.1 1.5 17.7 18.5 16.6 43.1C15.4 67.1 33.3 85.1 56.1 85.1C70.8 85.1 83.2 77.3 89.1 66.4C73.1 73.8 52.6 66.2 45.4 50.9C37.9 35.3 45.2 16.2 65.2 8.8Z"
        fill={`url(#${gradient})`}
      />
      <path
        d="M8.2 65.7C23.3 49.8 36.4 43.7 52.1 48.8C67.8 54 78.5 52.8 89.4 44.4C82.8 59.1 69.2 66.4 53.9 62.1C37.3 57.4 25.1 57.8 8.2 65.7Z"
        fill="var(--brand-wave, #beeef6)"
      />
      <path
        d="M17.7 70.8C31.8 62.4 43.2 61.2 55.3 65.4C68.4 70 79.5 66.3 86.1 60.3C79.8 72.2 68.8 77.2 55.4 72.3C42.5 67.6 31.1 67.5 17.7 70.8Z"
        fill="#fff"
        fillOpacity=".85"
      />
      <path
        d="m76.1 12.2 2.6 8.3 8.3 2.6-8.3 2.6-2.6 8.3-2.6-8.3-8.3-2.6 8.3-2.6 2.6-8.3Z"
        fill="#f4e3bb"
      />
      <circle cx="88.1" cy="10.9" r="1.6" fill="#fff" fillOpacity=".8" />
    </svg>
  );
}

export default function BrandLogo() {
  return (
    <span className="brand-logo">
      <BrandMark />
      <span className="brand-logo-wordmark">
        Blue<span>Moon</span>
      </span>
    </span>
  );
}
