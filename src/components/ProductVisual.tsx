import { useState } from 'react';
import type { Product } from '../types/store';

interface ProductVisualProps {
  product: Product;
  className?: string;
}

export function ProductVisual({ product, className = '' }: ProductVisualProps) {
  const [imgError, setImgError] = useState(false);

  if (product.image && !imgError) {
    return (
      <div
        className={`relative aspect-[4/3] w-full overflow-hidden bg-limestone ${className}`}
      >
        <img
          src={product.image}
          alt={product.imageAlt}
          referrerPolicy="no-referrer"
          onError={() => setImgError(true)}
          className="h-full w-full object-cover transition-transform duration-300 ease-out group-hover:scale-[1.03]"
        />
      </div>
    );
  }

  // Bespoke technical specimen plate in Royal Navy, Gold & Cobalt for intangible services or resilient fallback
  return (
    <div
      className={`relative aspect-[4/3] w-full overflow-hidden bg-obsidian p-6 text-alabaster ${className}`}
    >
      <svg
        aria-hidden="true"
        viewBox="0 0 400 300"
        className="absolute inset-0 h-full w-full opacity-35"
        fill="none"
      >
        <defs>
          <pattern
            id={`grid-${product.id}`}
            width="24"
            height="24"
            patternUnits="userSpaceOnUse"
          >
            <path
              d="M 24 0 L 0 0 0 24"
              stroke="#3B7DD8"
              strokeWidth="0.6"
              strokeOpacity="0.45"
            />
          </pattern>
        </defs>
        <rect width="400" height="300" fill={`url(#grid-${product.id})`} />
        <circle cx="200" cy="150" r="78" stroke="#D4AF5A" strokeWidth="1" />
        <circle cx="200" cy="150" r="46" stroke="#5A96EB" strokeWidth="0.85" strokeDasharray="4 4" />
        <line x1="60" y1="150" x2="340" y2="150" stroke="#F4F7FB" strokeWidth="0.75" strokeOpacity="0.5" />
        <line x1="200" y1="40" x2="200" y2="260" stroke="#F4F7FB" strokeWidth="0.75" strokeOpacity="0.5" />
        <rect x="116" y="96" width="168" height="108" stroke="#D4AF5A" strokeWidth="0.75" strokeOpacity="0.7" />
      </svg>

      <div className="relative flex h-full flex-col justify-between border border-brass-light/30 p-4">
        <div className="flex items-center justify-between text-[11px] font-mono tracking-wider text-brass-light">
          <span>{product.accessionCode}</span>
          <span className="text-cobalt-light">SPECIMEN PLATE</span>
        </div>

        <div className="my-auto text-center">
          <p className="font-serif text-2xl font-medium tracking-tight text-alabaster">
            {product.name}
          </p>
          <p className="mt-1 text-xs text-alabaster/75">
            {product.specs.format}
          </p>
        </div>

        <div className="flex items-center justify-between border-t border-alabaster/15 pt-2.5 text-[11px] font-mono text-alabaster/70">
          <span>VANFIREZ MUSEUM</span>
          <span>{product.fulfillment === 'digital' ? 'DIGITAL BRIEF' : 'ARCHIVE'}</span>
        </div>
      </div>
    </div>
  );
}
