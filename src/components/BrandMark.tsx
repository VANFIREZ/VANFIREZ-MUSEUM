interface BrandMarkProps {
  size?: number;
  className?: string;
}

export function BrandMark({ size = 34, className = '' }: BrandMarkProps) {
  return (
    <img
      src="/logo-mark.png"
      alt=""
      width={size}
      height={size}
      aria-hidden="true"
      referrerPolicy="no-referrer"
      className={`shrink-0 rounded-md object-contain ring-1 ring-frame/70 ${className}`}
    />
  );
}
