import { useState } from 'react';
import { ArrowRight, History, ShieldCheck, UploadCloud } from 'lucide-react';
import { HERO_IMAGE, VANFIREZ_GROUP_URL } from '../data/catalog';
import { PWAInstallButton } from './PWAInstallButton';

const DIVISION_PILLARS = [
  {
    index: '01',
    accent: 'text-accent-gold',
    title: 'Digital Editions',
    detail: 'Structured monographs & reference guides',
  },
  {
    index: '02',
    accent: 'text-accent-blue',
    title: 'Technical Education',
    detail: 'Applied courses & workshop manuals',
  },
  {
    index: '03',
    accent: 'text-accent-gold',
    title: 'Applied Technology',
    detail: 'Workflow toolkits & software consultation',
  },
  {
    index: '04',
    accent: 'text-accent-blue',
    title: 'Physical Goods',
    detail: 'Curated everyday hardware & tools',
  },
];

interface HeroSectionProps {
  onOpenAdmin: () => void;
  onOpenOrders: () => void;
  onOpenSell: () => void;
}

export function HeroSection({
  onOpenAdmin,
  onOpenOrders,
  onOpenSell,
}: HeroSectionProps) {
  const [imgError, setImgError] = useState(false);

  return (
    <section className="relative overflow-hidden border-b border-frame bg-canvas text-fg transition-colors duration-300">
      {/* Subtle shimmering dual-tone accent line matching the Gold & Blue Prism logo */}
      <div className="animate-shimmer-bar h-[3px] w-full" aria-hidden="true" />

      {/* Quiet drifting ambient glow orbs */}
      <div
        aria-hidden="true"
        className="animate-float-slow pointer-events-none absolute -right-28 -top-20 h-[460px] w-[460px] rounded-full blur-3xl"
        style={{ backgroundColor: 'var(--vfz-glow-1)' }}
      />
      <div
        aria-hidden="true"
        className="animate-float-slow-reverse pointer-events-none absolute -left-24 bottom-0 h-[360px] w-[360px] rounded-full blur-3xl"
        style={{ backgroundColor: 'var(--vfz-glow-2)' }}
      />

      <div className="relative mx-auto max-w-[1200px] px-6 py-12 lg:px-8 lg:py-16">
        <div className="grid grid-cols-1 items-stretch gap-10 lg:grid-cols-12 lg:gap-12">
          <div className="flex flex-col justify-between lg:col-span-5">
            <div>
              <p
                className="animate-hero-enter font-mono text-[11px] font-medium tracking-[0.18em] text-accent-gold uppercase"
                style={{ animationDelay: '40ms' }}
              >
                A Sub-Division of{' '}
                <a
                  href={VANFIREZ_GROUP_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-accent-blue underline underline-offset-4 decoration-accent-blue/50 transition-colors hover:text-fg hover:decoration-fg"
                >
                  VANFIREZ GROUP
                </a>
              </p>

              <h1
                className="animate-hero-enter mt-5 font-serif text-4xl font-semibold leading-[1.06] tracking-tight text-fg text-balance sm:text-5xl lg:text-[3.6rem]"
                style={{ animationDelay: '120ms' }}
              >
                Discover more. Acquire tools built to endure.
              </h1>

              <p
                className="animate-hero-enter mt-5 max-w-prose text-base leading-relaxed text-fg-muted"
                style={{ animationDelay: '200ms' }}
              >
                VANFIREZ MUSEUM curates digital resources, technical education,
                software services, and tactile physical essentials inside a single
                disciplined archive.
              </p>
            </div>

            <div
              className="animate-hero-enter mt-9 flex flex-wrap items-center gap-4"
              style={{ animationDelay: '280ms' }}
            >
              <a
                href="#collection"
                className="group inline-flex min-h-[46px] items-center gap-2.5 rounded-md bg-cta px-6 py-3 text-sm font-semibold text-cta-ink transition-all duration-150 hover:bg-cta-hover active:scale-[0.98] whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-blue"
              >
                <span>Explore Collection</span>
                <ArrowRight
                  className="h-4 w-4 transition-transform duration-200 group-hover:translate-x-1"
                  aria-hidden="true"
                />
              </a>
              <a
                href="#division"
                className="inline-flex min-h-[46px] items-center rounded-md border border-frame bg-panel/60 px-5 py-3 text-sm font-medium text-fg transition-colors duration-150 hover:border-accent-blue hover:text-accent-blue whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-gold"
              >
                About the Division
              </a>
              <button
                type="button"
                onClick={onOpenOrders}
                className="inline-flex min-h-[46px] items-center gap-2 rounded-md border border-accent-blue/60 bg-panel/60 px-5 py-3 text-sm font-medium text-fg transition-colors duration-150 hover:border-accent-blue hover:text-accent-blue whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-blue"
              >
                <History className="h-4 w-4 text-accent-blue" aria-hidden="true" />
                <span>My Purchases</span>
              </button>
              <button
                type="button"
                onClick={onOpenSell}
                className="inline-flex min-h-[46px] items-center gap-2 rounded-md border border-accent-gold/60 bg-panel/60 px-5 py-3 text-sm font-medium text-fg transition-colors duration-150 hover:border-accent-gold hover:text-accent-gold whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-gold"
              >
                <UploadCloud className="h-4 w-4 text-accent-gold" aria-hidden="true" />
                <span>Sell Digital</span>
              </button>
              <button
                type="button"
                onClick={onOpenAdmin}
                className="inline-flex min-h-[46px] items-center gap-2 rounded-md border border-accent-gold/60 bg-panel/60 px-5 py-3 text-sm font-medium text-fg transition-colors duration-150 hover:border-accent-gold hover:text-accent-gold whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-gold"
              >
                <ShieldCheck className="h-4 w-4 text-accent-gold" aria-hidden="true" />
                <span>Admin Catalog</span>
              </button>
              <PWAInstallButton variant="hero" />
            </div>
          </div>

          <div
            className="animate-hero-enter flex flex-col lg:col-span-7"
            style={{ animationDelay: '180ms' }}
          >
            <figure className="flex flex-1 flex-col">
              <div className="group relative flex-1 overflow-hidden rounded-lg border border-frame bg-panel aspect-[16/10] lg:aspect-auto lg:min-h-[400px] shadow-2xl">
                {!imgError ? (
                  <img
                    src={HERO_IMAGE}
                    alt="VANFIREZ MUSEUM gallery display of hardcover technical monographs, precision calipers, and brushed brass vessels on travertine plinths"
                    referrerPolicy="no-referrer"
                    onError={() => setImgError(true)}
                    className="h-full w-full object-cover transition-transform duration-700 ease-out group-hover:scale-[1.03]"
                  />
                ) : (
                  <div className="flex h-full w-full flex-col items-center justify-center bg-[#000717] p-8 text-center">
                    <img
                      src="/src/assets/images/official_vanfirez_museum_logo.jpg"
                      alt="VANFIREZ MUSEUM emblem"
                      referrerPolicy="no-referrer"
                      className="h-48 w-48 object-contain"
                    />
                  </div>
                )}

                <div className="pointer-events-none absolute inset-x-0 bottom-0 h-20 bg-gradient-to-t from-obsidian/80 via-obsidian/20 to-transparent" />
                <div className="absolute bottom-4 left-4 right-4 flex items-end justify-between gap-4">
                  <span className="font-mono text-[11px] uppercase tracking-[0.16em] text-brass-light">
                    Permanent Collection
                  </span>
                  <span className="font-mono text-[11px] uppercase tracking-[0.16em] text-alabaster/85">
                    NGN · Dual Fulfillment
                  </span>
                </div>
              </div>

              <figcaption className="mt-3 flex items-center justify-between text-xs text-fg-muted">
                <span className="font-serif italic">
                  Fig. 01 — Curated editions, workshop instruments, and everyday objects.
                </span>
                <span className="font-mono text-[11px] uppercase tracking-wider text-accent-blue">
                  Archive 2026
                </span>
              </figcaption>
            </figure>
          </div>
        </div>

        <div
          className="animate-hero-enter mt-12 grid grid-cols-1 gap-px overflow-hidden rounded-lg border border-frame bg-frame sm:grid-cols-2 lg:grid-cols-4"
          style={{ animationDelay: '340ms' }}
        >
          {DIVISION_PILLARS.map((pillar) => (
            <div
              key={pillar.index}
              className="bg-panel px-5 py-5 transition-colors duration-200 hover:bg-panel-alt"
            >
              <p className={`font-mono text-xs font-medium tabular-nums ${pillar.accent}`}>
                {pillar.index} /
              </p>
              <h2 className="mt-1.5 text-sm font-semibold text-fg">
                {pillar.title}
              </h2>
              <p className="mt-1 text-xs leading-relaxed text-fg-muted">
                {pillar.detail}
              </p>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
