import { useId } from 'react';

interface Props {
  size?: number;
  className?: string;
}

/** BrandPilot hang-tag + launch-arrow + emerald pinhole vector mark. */
export function BrandMark({ size = 28, className }: Props) {
  const maskId = useId();
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 48 48"
      width={size}
      height={size}
      className={className}
      aria-hidden="true"
      focusable="false"
    >
      <defs>
        <mask id={maskId}>
          <rect width="48" height="48" fill="#ffffff" />
          <path
            d="M0 20.6 H23.5 L19.2 13.8 L34.8 24 L19.2 34.2 L23.5 27.4 H0 Z"
            fill="#000000"
          />
        </mask>
      </defs>
      <path
        d="M25.2 5 H39.5 A3.5 3.5 0 0 1 43 8.5 V22.8 A3.5 3.5 0 0 1 42 25.3 L24.8 42.5 A3.5 3.5 0 0 1 19.8 42.5 L5.5 28.2 A3.5 3.5 0 0 1 5.5 23.2 L22.7 6 A3.5 3.5 0 0 1 25.2 5 Z"
        fill="currentColor"
        mask={`url(#${maskId})`}
      />
      <circle cx="35.8" cy="12.2" r="3.1" fill="#10b981" />
    </svg>
  );
}
