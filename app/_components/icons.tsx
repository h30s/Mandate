interface IconProps {
  size?: number;
  className?: string;
}

function IconBase({
  size = 24,
  className,
  children,
}: IconProps & { children: React.ReactNode }) {
  return (
    <svg
      viewBox="0 0 24 24"
      width={size}
      height={size}
      className={className}
      fill="none"
      stroke="currentColor"
      strokeWidth={1.6}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {children}
    </svg>
  );
}

export function IconShield({ size, className }: IconProps) {
  return (
    <IconBase size={size} className={className}>
      <path d="M12 3l7 3v5.2c0 4.6-3 8.3-7 9.8-4-1.5-7-5.2-7-9.8V6l7-3z" />
      <path d="M9 12l2 2 4-4.2" />
    </IconBase>
  );
}

export function IconBolt({ size, className }: IconProps) {
  return (
    <IconBase size={size} className={className}>
      <path d="M13 2 4 14h6l-1 8 9-12h-6l1-8z" strokeLinejoin="round" />
    </IconBase>
  );
}

export function IconHandshake({ size, className }: IconProps) {
  return (
    <IconBase size={size} className={className}>
      <path d="M2 12l4-3 3 1.6" />
      <path d="M22 12l-4-3-3 1.6" />
      <path d="M9 10.6l3.4 2.6a1.6 1.6 0 0 0 2-.1 1.5 1.5 0 0 0 0-2.2l-2.6-2.3" />
      <path d="M12.4 13.2l1.4 1.2a1.5 1.5 0 0 0 2.1-.2 1.5 1.5 0 0 0-.1-2" />
      <path d="M6 9.6l3.4 3a1.4 1.4 0 0 0 1.9-.1" />
      <path d="M2 12l3 4.2a1.6 1.6 0 0 0 2.2.3l.8-.6" />
      <path d="M22 12l-3 4.2a1.6 1.6 0 0 1-2.2.3l-.6-.4" />
    </IconBase>
  );
}

export function IconScroll({ size, className }: IconProps) {
  return (
    <IconBase size={size} className={className}>
      <path d="M6 3h11a2 2 0 0 1 2 2v13.5a1.5 1.5 0 0 1-3 0V4" />
      <path d="M6 3a2 2 0 0 0-2 2v13.5A2.5 2.5 0 0 0 6.5 21H16" />
      <path d="M8 8h6M8 11.5h6M8 15h3.5" />
    </IconBase>
  );
}

export function IconLock({ size, className }: IconProps) {
  return (
    <IconBase size={size} className={className}>
      <rect x="5" y="11" width="14" height="9" rx="2" />
      <path d="M8 11V7a4 4 0 0 1 8 0v4" />
      <circle cx="12" cy="15.2" r="1.4" fill="currentColor" stroke="none" />
    </IconBase>
  );
}

export function IconPause({ size, className }: IconProps) {
  return (
    <IconBase size={size} className={className}>
      <rect x="6" y="4" width="4" height="16" rx="1.2" />
      <rect x="14" y="4" width="4" height="16" rx="1.2" />
    </IconBase>
  );
}

export function IconCheck({ size, className }: IconProps) {
  return (
    <IconBase size={size} className={className}>
      <circle cx="12" cy="12" r="9" />
      <path d="M8 12.3l2.5 2.5L16 9.3" />
    </IconBase>
  );
}

export function IconCoin({ size, className }: IconProps) {
  return (
    <IconBase size={size} className={className}>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 7v10M9.5 9.3c0-1 1.1-1.8 2.5-1.8s2.5.7 2.5 1.6c0 2.4-5 1.2-5 3.6 0 .9 1.1 1.6 2.5 1.6s2.5-.8 2.5-1.8" />
    </IconBase>
  );
}

export function IconRepeat({ size, className }: IconProps) {
  return (
    <IconBase size={size} className={className}>
      <path d="M4 7h11a4 4 0 0 1 4 4v1" />
      <path d="M17 9l3-2.6L17 4" />
      <path d="M20 17H9a4 4 0 0 1-4-4v-1" />
      <path d="M7 15l-3 2.6L7 20" />
    </IconBase>
  );
}

export function IconLink({ size, className }: IconProps) {
  return (
    <IconBase size={size} className={className}>
      <path d="M9.5 14.5l5-5" />
      <path d="M8 16.5l-1.8 1.8a3.2 3.2 0 0 1-4.5-4.5L4.5 11" />
      <path d="M16 7.5l1.8-1.8a3.2 3.2 0 0 1 4.5 4.5L19.5 13" />
    </IconBase>
  );
}

export function IconEye({ size, className }: IconProps) {
  return (
    <IconBase size={size} className={className}>
      <path d="M2 12s3.8-6.5 10-6.5S22 12 22 12s-3.8 6.5-10 6.5S2 12 2 12z" />
      <circle cx="12" cy="12" r="2.8" />
    </IconBase>
  );
}
