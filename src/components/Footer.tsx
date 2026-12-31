import { ArrowUpRight, Mail, Phone, Send } from 'lucide-react';
import {
  BUSINESS_EMAIL,
  BUSINESS_OWNER_NAME,
  BUSINESS_PHONE_DISPLAY,
  BUSINESS_PHONE_RAW,
  BUSINESS_TELEGRAM_URL,
  VANFIREZ_GROUP_URL,
} from '../data/catalog';
import type { ThemeId } from '../hooks/useTheme';
import { BrandMark } from './BrandMark';
import { PWAInstallButton } from './PWAInstallButton';
import { ThemeSwitcher } from './ThemeSwitcher';

interface FooterProps {
  theme: ThemeId;
  onChangeTheme: (next: ThemeId) => void;
  onNavigateStore: (sectionId?: string) => void;
  onOpenCheckout: () => void;
  onOpenOrders: () => void;
  onOpenSell: () => void;
  onOpenAdmin: () => void;
  showPoliciesLink?: boolean;
  onOpenPolicies?: () => void;
}

export function Footer({
  theme,
  onChangeTheme,
  onNavigateStore,
  onOpenCheckout,
  onOpenOrders,
  onOpenSell,
  onOpenAdmin,
  showPoliciesLink = false,
  onOpenPolicies,
}: FooterProps) {
  const year = new Date().getFullYear();

  return (
    <footer className="border-t border-frame bg-canvas text-fg transition-colors duration-300">
      <div className="animate-shimmer-bar h-[2px] w-full" aria-hidden="true" />

      <div className="mx-auto max-w-[1200px] px-6 py-12 lg:px-8">
        <div className="grid grid-cols-1 gap-10 md:grid-cols-12">
          <div className="md:col-span-5">
            <div className="flex items-center gap-3">
              <BrandMark size={38} />
              <div>
                <p className="font-serif text-lg font-semibold tracking-wide text-fg">
                  VANFIREZ MUSEUM
                </p>
                <p className="mt-0.5 text-xs text-fg-muted">
                  A Sub-Division of{' '}
                  <a
                    href={VANFIREZ_GROUP_URL}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="font-medium text-accent-blue underline underline-offset-4 decoration-accent-blue/40 hover:text-fg hover:decoration-fg"
                  >
                    VANFIREZ GROUP
                  </a>{' '}
                  · Priced in NGN (₦)
                </p>
              </div>
            </div>
            <p className="mt-4 text-xs leading-relaxed text-fg-muted">
              Managed by{' '}
              <strong className="font-semibold text-fg">
                {BUSINESS_OWNER_NAME}
              </strong>
              . Digital resources, education, software services, and curated
              physical essentials.
            </p>
          </div>

          <div className="md:col-span-4">
            <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-accent-gold">
              Contact &amp; Support
            </p>
            <ul className="mt-3 space-y-2.5 text-xs text-fg-muted">
              <li>
                <a
                  href={`mailto:${BUSINESS_EMAIL}`}
                  className="inline-flex items-center gap-2 transition-colors hover:text-accent-gold"
                >
                  <Mail className="h-3.5 w-3.5 shrink-0 text-accent-gold" aria-hidden="true" />
                  <span className="break-all">{BUSINESS_EMAIL}</span>
                </a>
              </li>
              <li>
                <a
                  href={`tel:${BUSINESS_PHONE_RAW}`}
                  className="inline-flex items-center gap-2 transition-colors hover:text-accent-gold"
                >
                  <Phone className="h-3.5 w-3.5 shrink-0 text-accent-blue" aria-hidden="true" />
                  <span className="tabular-nums">{BUSINESS_PHONE_DISPLAY}</span>
                </a>
              </li>
              <li>
                <a
                  href={BUSINESS_TELEGRAM_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-2 transition-colors hover:text-accent-gold"
                >
                  <Send className="h-3.5 w-3.5 shrink-0 text-accent-gold" aria-hidden="true" />
                  <span>Message on Telegram</span>
                </a>
              </li>
              <li>
                <a
                  href={VANFIREZ_GROUP_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 text-accent-blue transition-colors hover:text-fg"
                >
                  <span>Visit VANFIREZ GROUP</span>
                  <ArrowUpRight className="h-3 w-3" aria-hidden="true" />
                </a>
              </li>
            </ul>
          </div>

          <div className="md:col-span-3">
            <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-accent-gold">
              Explore
            </p>
            <nav
              aria-label="Footer navigation"
              className="mt-3 flex flex-col items-start gap-2 text-xs font-medium text-fg-muted"
            >
              <button
                type="button"
                onClick={() => onNavigateStore('collection')}
                className="hover:text-fg cursor-pointer"
              >
                Collection
              </button>
              <button
                type="button"
                onClick={() => onNavigateStore('division')}
                className="hover:text-fg cursor-pointer"
              >
                Division &amp; Contact
              </button>
              <button
                type="button"
                onClick={onOpenCheckout}
                className="hover:text-accent-gold cursor-pointer"
              >
                Checkout
              </button>
              <button
                type="button"
                onClick={onOpenOrders}
                className="hover:text-accent-gold cursor-pointer"
              >
                My Purchases
              </button>
              {showPoliciesLink && onOpenPolicies && (
                <button
                  type="button"
                  onClick={onOpenPolicies}
                  className="hover:text-accent-gold cursor-pointer"
                >
                  Policies &amp; FAQ
                </button>
              )}
              <button
                type="button"
                onClick={onOpenSell}
                className="hover:text-accent-gold cursor-pointer"
              >
                Sell Digital Products
              </button>
              <button
                type="button"
                onClick={onOpenAdmin}
                className="hover:text-accent-gold cursor-pointer"
              >
                Admin Catalog
              </button>
            </nav>
          </div>
        </div>

        <div className="mt-10 flex flex-wrap items-center justify-between gap-4 border-t border-frame pt-6">
          <p className="text-xs text-fg-muted tabular-nums">
            © {year} VANFIREZ MUSEUM · {BUSINESS_OWNER_NAME}. All rights reserved.
          </p>
          <div className="flex flex-wrap items-center gap-3">
            <ThemeSwitcher
              theme={theme}
              onChangeTheme={onChangeTheme}
              placement="footer"
            />
            <PWAInstallButton variant="footer" />
          </div>
        </div>
      </div>
    </footer>
  );
}
