import React from 'react';

interface SunMedXLogoProps {
  className?: string;
}

export const SunMedXLogo: React.FC<SunMedXLogoProps> = ({ className = '' }) => {
  return (
    <span className={`inline-flex items-center gap-2.5 whitespace-nowrap shrink-0 ${className}`}>
      <svg
        width="32"
        height="32"
        viewBox="0 0 64 64"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        aria-hidden="true"
        className="shrink-0"
      >
        <rect
          width="64"
          height="64"
          rx="14"
          className="fill-[#1F1F6B] dark:fill-[#2B2B8C]"
        />
        <path
          d="M27 15h10v12h12v10H37v12H27V37H15V27h12V15z"
          fill="#FFFFFF"
        />
        <circle cx="48" cy="16" r="6" fill="#D9232D" />
      </svg>
      <span className="text-xl font-bold tracking-tight text-[#1F1F6B] dark:text-white">
        SunMed<span className="text-[#D9232D]">X</span>
      </span>
    </span>
  );
};
