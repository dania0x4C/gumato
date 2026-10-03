// 화면 전반에서 쓰는 선 아이콘입니다. 외부 아이콘 폰트/CDN을 쓰지 않도록(CSP, 로딩 속도)
// 인라인 SVG로 둡니다. 모두 24x24 기준이며 크기는 className(h-*, w-*)으로 조절합니다.

interface IconProps {
  className?: string;
  strokeWidth?: number;
}

function Svg({
  className = 'h-6 w-6',
  strokeWidth = 2,
  children,
}: IconProps & { children: React.ReactNode }): JSX.Element {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
    >
      {children}
    </svg>
  );
}

export const SearchIcon = (props: IconProps): JSX.Element => (
  <Svg {...props}>
    <circle cx="11" cy="11" r="7" />
    <path d="M20 20l-3.5-3.5" />
  </Svg>
);

export const BagIcon = (props: IconProps): JSX.Element => (
  <Svg {...props}>
    <path d="M5 8h14l-1 12H6L5 8z" />
    <path d="M9 8V6a3 3 0 016 0v2" />
  </Svg>
);

export const MenuIcon = (props: IconProps): JSX.Element => (
  <Svg {...props}>
    <path d="M4 6h16M4 12h16M4 18h16" />
  </Svg>
);

export const CloseIcon = (props: IconProps): JSX.Element => (
  <Svg {...props}>
    <path d="M6 6l12 12M18 6L6 18" />
  </Svg>
);

export const ChevronRightIcon = (props: IconProps): JSX.Element => (
  <Svg {...props}>
    <path d="M9 6l6 6-6 6" />
  </Svg>
);

export const ChevronLeftIcon = (props: IconProps): JSX.Element => (
  <Svg {...props}>
    <path d="M15 6l-6 6 6 6" />
  </Svg>
);

export const ChevronDownIcon = (props: IconProps): JSX.Element => (
  <Svg {...props}>
    <path d="M6 9l6 6 6-6" />
  </Svg>
);

export const ChevronUpIcon = (props: IconProps): JSX.Element => (
  <Svg {...props}>
    <path d="M6 15l6-6 6 6" />
  </Svg>
);

export const HeartIcon = ({ filled, ...props }: IconProps & { filled?: boolean }): JSX.Element => (
  <svg
    xmlns="http://www.w3.org/2000/svg"
    viewBox="0 0 24 24"
    fill={filled ? 'currentColor' : 'none'}
    stroke="currentColor"
    strokeWidth={props.strokeWidth ?? 2}
    strokeLinecap="round"
    strokeLinejoin="round"
    className={props.className ?? 'h-6 w-6'}
    aria-hidden="true"
  >
    <path d="M12 20s-7-4.4-7-10a4 4 0 017-2.6A4 4 0 0119 10c0 5.6-7 10-7 10z" />
  </svg>
);

export const ChatIcon = (props: IconProps): JSX.Element => (
  <Svg {...props}>
    <path d="M5 18l-1.5 3 4-1.5A8.5 8.5 0 1012 3.5 8.5 8.5 0 003.5 12c0 2.2.8 4.2 2.2 5.7" />
    <path d="M8.5 12h.01M12 12h.01M15.5 12h.01" strokeWidth={2.6} />
  </Svg>
);

export const UserIcon = (props: IconProps): JSX.Element => (
  <Svg {...props}>
    <circle cx="12" cy="8" r="4" />
    <path d="M4 21a8 8 0 0116 0" />
  </Svg>
);

export const ArrowUpIcon = (props: IconProps): JSX.Element => (
  <Svg {...props}>
    <path d="M12 19V5M6 11l6-6 6 6" />
  </Svg>
);

export const MinusIcon = (props: IconProps): JSX.Element => (
  <Svg {...props}>
    <path d="M6 12h12" />
  </Svg>
);

export const PlusIcon = (props: IconProps): JSX.Element => (
  <Svg {...props}>
    <path d="M12 6v12M6 12h12" />
  </Svg>
);

export const StarIcon = (props: IconProps): JSX.Element => (
  <svg
    xmlns="http://www.w3.org/2000/svg"
    viewBox="0 0 24 24"
    fill="currentColor"
    className={props.className ?? 'h-4 w-4'}
    aria-hidden="true"
  >
    <path d="M12 3.5l2.6 5.3 5.9.9-4.3 4.1 1 5.8-5.2-2.8-5.2 2.8 1-5.8L3.5 9.7l5.9-.9L12 3.5z" />
  </svg>
);

export const LeafIcon = (props: IconProps): JSX.Element => (
  <Svg {...props}>
    <path d="M5 19c0-8 5-14 15-15-1 10-7 15-15 15z" />
    <path d="M5 19l7-7" />
  </Svg>
);

export const InfoIcon = (props: IconProps): JSX.Element => (
  <Svg {...props}>
    <circle cx="12" cy="12" r="9" />
    <path d="M12 11v5M12 8h.01" />
  </Svg>
);
