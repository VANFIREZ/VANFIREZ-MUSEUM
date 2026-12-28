import { ArrowUpRight, Mail, Phone, Send } from 'lucide-react';
import {
  BUSINESS_EMAIL,
  BUSINESS_OWNER_NAME,
  BUSINESS_PHONE_DISPLAY,
  BUSINESS_PHONE_RAW,
  BUSINESS_TELEGRAM_URL,
  VANFIREZ_GROUP_URL,
} from '../data/catalog';
import { Reveal } from './Reveal';

const WINNING_LOGO_SRC = '/src/assets/images/official_vanfirez_museum_logo.jpg';

export function DivisionSection() {
  return (
    <section
      id="division"
      className="relative border-b border-frame bg-canvas py-16 text-fg transition-colors duration-300 lg:py-24"
    >
      <div className="mx-auto max-w-[1200px] px-6 lg:px-8">
        <div className="grid grid-cols-1 items-center gap-12 lg:grid-cols-12 lg:gap-16">
          <Reveal className="lg:col-span-5">
            <div className="mb-8 inline-flex items-center justify-center rounded-xl border border-frame bg-[#000717] p-3 shadow-xl transition-transform duration-300 hover:scale-[1.02]">
              <img
                src={WINNING_LOGO_SRC}
                alt="VANFIREZ MUSEUM official golden portal and blue circuit V emblem"
                referrerPolicy="no-referrer"
                className="h-44 w-44 rounded-lg object-contain sm:h-52 sm:w-52"
              />
            </div>

            <p className="font-mono text-[11px] font-medium tracking-[0.18em] text-accent-gold uppercase">
              VANFIREZ GROUP · Official Sub-Division
            </p>
            <h2 className="mt-3 font-serif text-3xl font-semibold leading-tight tracking-tight text-fg text-balance sm:text-4xl">
              More than a storefront. A working archive.
            </h2>
            <p className="mt-5 text-sm leading-relaxed tracking-[0.01em] text-fg-muted">
              VANFIREZ MUSEUM operates as the curated commerce, publishing, and
              applied knowledge sub-division of VANFIREZ GROUP—complementing the
              group&apos;s practical AI systems, software tools, digital
              publications, and STEAM learning initiatives.
            </p>
            <p className="mt-3 text-xs text-fg-muted">
              Directed by{' '}
              <strong className="font-semibold text-fg">
                {BUSINESS_OWNER_NAME}
              </strong>
            </p>
            <p className="mt-5 font-serif text-xl italic text-accent-gold">
              Discover. Learn. Build. Grow.
            </p>
            <div className="mt-7">
              <a
                href={VANFIREZ_GROUP_URL}
                target="_blank"
                rel="noopener noreferrer"
                className="group inline-flex min-h-[42px] items-center gap-2 rounded-md border border-accent-gold/70 bg-panel px-5 py-2.5 text-xs font-semibold tracking-wide text-fg transition-all duration-150 hover:bg-cta hover:text-cta-ink hover:border-cta whitespace-nowrap"
              >
                <span>Visit VANFIREZ GROUP</span>
                <ArrowUpRight
                  className="h-3.5 w-3.5 transition-transform duration-200 group-hover:translate-x-0.5 group-hover:-translate-y-0.5"
                  aria-hidden="true"
                />
              </a>
            </div>
          </Reveal>

          <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:col-span-7">
            <Reveal delayMs={40}>
              <div className="h-full rounded-lg border border-frame bg-panel p-6 transition-all duration-200 hover:-translate-y-0.5 hover:border-accent-gold">
                <p className="font-mono text-xs text-accent-gold">01. Parent Mandate</p>
                <h3 className="mt-2 text-base font-semibold text-fg">
                  Backed by VANFIREZ GROUP
                </h3>
                <p className="mt-2 text-sm leading-relaxed text-fg-muted">
                  Designed as an accessible public front for the group&apos;s
                  educational resources, digital systems, and physical product
                  initiatives.
                </p>
              </div>
            </Reveal>

            <Reveal delayMs={100}>
              <div className="h-full rounded-lg border border-frame bg-panel p-6 transition-all duration-200 hover:-translate-y-0.5 hover:border-accent-blue">
                <p className="font-mono text-xs text-accent-blue">02. Dual Fulfillment</p>
                <h3 className="mt-2 text-base font-semibold text-fg">
                  Digital &amp; Physical Readiness
                </h3>
                <p className="mt-2 text-sm leading-relaxed text-fg-muted">
                  Digital editions and consultations route electronically, while
                  physical kits validate shipping details separately so mixed
                  orders remain transparent.
                </p>
              </div>
            </Reveal>

            <Reveal delayMs={160}>
              <div className="h-full rounded-lg border border-frame bg-panel p-6 transition-all duration-200 hover:-translate-y-0.5 hover:border-accent-blue">
                <p className="font-mono text-xs text-accent-blue">03. Transparent Pricing</p>
                <h3 className="mt-2 text-base font-semibold text-fg">
                  Listed in Nigerian Naira (₦)
                </h3>
                <p className="mt-2 text-sm leading-relaxed text-fg-muted">
                  Clear item totals with delivery fee confirmation before any
                  payment is collected—no hidden surcharges at review.
                </p>
              </div>
            </Reveal>

            <Reveal delayMs={220}>
              <div className="h-full rounded-lg border border-frame bg-panel p-6 transition-all duration-200 hover:-translate-y-0.5 hover:border-accent-gold">
                <p className="font-mono text-xs text-accent-gold">04. Direct Contact</p>
                <h3 className="mt-2 text-base font-semibold text-fg">
                  {BUSINESS_OWNER_NAME}
                </h3>
                <p className="mt-1.5 text-xs leading-relaxed text-fg-muted">
                  Questions about an order, digital file, or custom setup? Reach
                  us directly:
                </p>
                <div className="mt-3 space-y-2 text-xs">
                  <a
                    href={`mailto:${BUSINESS_EMAIL}`}
                    className="flex items-center gap-2 font-medium text-fg transition-colors hover:text-accent-gold"
                  >
                    <Mail className="h-3.5 w-3.5 shrink-0 text-accent-gold" aria-hidden="true" />
                    <span className="break-all">{BUSINESS_EMAIL}</span>
                  </a>
                  <a
                    href={`tel:${BUSINESS_PHONE_RAW}`}
                    className="flex items-center gap-2 font-medium text-fg transition-colors hover:text-accent-gold"
                  >
                    <Phone className="h-3.5 w-3.5 shrink-0 text-accent-blue" aria-hidden="true" />
                    <span className="tabular-nums">{BUSINESS_PHONE_DISPLAY}</span>
                  </a>
                  <a
                    href={BUSINESS_TELEGRAM_URL}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-2 font-medium text-accent-gold transition-colors hover:text-fg"
                  >
                    <Send className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    <span>Message on Telegram</span>
                  </a>
                </div>
              </div>
            </Reveal>
          </div>
        </div>
      </div>
    </section>
  );
}
