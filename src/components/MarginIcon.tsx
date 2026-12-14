import React from 'react';

interface MarginIconProps {
  size?: number;
  className?: string;
}

export const MarginIcon: React.FC<MarginIconProps> = ({ size = 88, className = '' }) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 96 96"
    fill="none"
    xmlns="http://www.w3.org/2000/svg"
    className={className}
    aria-hidden="true"
  >
    <defs>
      <linearGradient id="margin-bg" x1="8" y1="6" x2="88" y2="90" gradientUnits="userSpaceOnUse">
        <stop stopColor="#4F5FE8" />
        <stop offset="1" stopColor="#2E3678" />
      </linearGradient>
      <linearGradient id="margin-pen" x1="56" y1="30" x2="78" y2="52" gradientUnits="userSpaceOnUse">
        <stop stopColor="#E2E8F0" />
        <stop offset="0.5" stopColor="#94A3B8" />
        <stop offset="1" stopColor="#334155" />
      </linearGradient>
    </defs>
    <rect x="4" y="4" width="88" height="88" rx="20" fill="url(#margin-bg)" />
    <rect
      x="5"
      y="5"
      width="86"
      height="86"
      rx="19"
      stroke="white"
      strokeOpacity="0.18"
      strokeWidth="2"
    />
    {/* Tilted Paper Sheet */}
    <g transform="rotate(-7 48 48)">
      <rect x="22" y="18" width="48" height="60" rx="5" fill="#FFFFFF" />
      <rect x="22" y="18" width="48" height="60" rx="5" stroke="#CBD5E1" strokeWidth="1" />
      {/* Red PDF Ribbon */}
      <path d="M22 25H42L39 30L42 35H22V25Z" fill="#E11D48" />
      <text
        x="25.5"
        y="32.2"
        fill="white"
        fontSize="6.5"
        fontWeight="700"
        fontFamily="Plus Jakarta Sans, sans-serif"
      >
        PDF
      </text>
      {/* Yellow Highlight Bars */}
      <rect x="29" y="43" width="32" height="5" rx="1.5" fill="#FDE047" />
      <rect x="29" y="52" width="24" height="5" rx="1.5" fill="#FDE047" />
      {/* Muted Text Lines */}
      <rect x="29" y="45" width="28" height="1.5" rx="0.75" fill="#475569" fillOpacity="0.65" />
      <rect x="29" y="54" width="20" height="1.5" rx="0.75" fill="#475569" fillOpacity="0.65" />
      <rect x="29" y="62" width="29" height="1.8" rx="0.9" fill="#94A3B8" fillOpacity="0.6" />
      {/* Blue Ink Squiggle */}
      <path
        d="M29 70C31 67.5 33 72.5 35 70C37 67.5 39 72.5 41 70"
        stroke="#4F46E5"
        strokeWidth="1.8"
        strokeLinecap="round"
      />
      {/* Sticky Note Accent */}
      <rect x="52" y="63" width="13" height="10" rx="1.5" fill="#FEF08A" stroke="#EAB308" strokeWidth="0.7" />
    </g>
    {/* Silver Pen Nib */}
    <g transform="rotate(34 65 44)">
      <rect x="61" y="18" width="8" height="36" rx="2.5" fill="url(#margin-pen)" />
      <path d="M61 54L65 65L69 54H61Z" fill="#CBD5E1" />
      <path d="M63.8 61.5L65 65L66.2 61.5H63.8Z" fill="#0F172A" />
    </g>
  </svg>
);
