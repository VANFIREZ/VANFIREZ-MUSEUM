import { useCallback, useEffect, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  AlertCircle,
  CheckCircle2,
  Coins,
  Globe,
  MapPin,
  Scale,
  Truck,
} from 'lucide-react';
import { formatNaira } from '../data/catalog';
import { fetchDeliverySettings, saveDeliverySettings } from '../lib/catalogService';
import { computeShippingQuote, DEFAULT_DELIVERY_SETTINGS } from '../lib/pricing';
import type { DeliverySettings } from '../types/store';

interface AdminDeliveryTabProps {
  user: User;
  onSettingsChanged: () => Promise<void>;
}

export function AdminDeliveryTab({
  user,
  onSettingsChanged,
}: AdminDeliveryTabProps) {
  const [enuguFee, setEnuguFee] = useState(String(DEFAULT_DELIVERY_SETTINGS.enuguFee));
  const [nigeriaFee, setNigeriaFee] = useState(String(DEFAULT_DELIVERY_SETTINGS.nigeriaFee));
  const [outsideAfricaFee, setOutsideAfricaFee] = useState(
    String(DEFAULT_DELIVERY_SETTINGS.outsideAfricaFee)
  );
  const [includedWeightKg, setIncludedWeightKg] = useState(
    String(DEFAULT_DELIVERY_SETTINGS.includedWeightKg ?? 2)
  );
  const [enuguPerKgFee, setEnuguPerKgFee] = useState(
    String(DEFAULT_DELIVERY_SETTINGS.enuguPerKgFee ?? 500)
  );
  const [nigeriaPerKgFee, setNigeriaPerKgFee] = useState(
    String(DEFAULT_DELIVERY_SETTINGS.nigeriaPerKgFee ?? 1000)
  );
  const [outsideAfricaPerKgFee, setOutsideAfricaPerKgFee] = useState(
    String(DEFAULT_DELIVERY_SETTINGS.outsideAfricaPerKgFee ?? 5000)
  );
  const [maxWeightKg, setMaxWeightKg] = useState(
    String(DEFAULT_DELIVERY_SETTINGS.maxWeightKg ?? 20)
  );
  const [usdRate, setUsdRate] = useState(
    String(DEFAULT_DELIVERY_SETTINGS.usdRate ?? 1550)
  );
  const [gbpRate, setGbpRate] = useState(
    String(DEFAULT_DELIVERY_SETTINGS.gbpRate ?? 1980)
  );
  const [eurRate, setEurRate] = useState(
    String(DEFAULT_DELIVERY_SETTINGS.eurRate ?? 1680)
  );
  const [note, setNote] = useState('');
  const [updatedAt, setUpdatedAt] = useState<string | undefined>(undefined);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  const loadSettings = useCallback(async () => {
    setLoading(true);
    try {
      const current = await fetchDeliverySettings();
      setEnuguFee(String(current.enuguFee));
      setNigeriaFee(String(current.nigeriaFee));
      setOutsideAfricaFee(String(current.outsideAfricaFee));
      setIncludedWeightKg(String(current.includedWeightKg ?? 2));
      setEnuguPerKgFee(String(current.enuguPerKgFee ?? 500));
      setNigeriaPerKgFee(String(current.nigeriaPerKgFee ?? 1000));
      setOutsideAfricaPerKgFee(String(current.outsideAfricaPerKgFee ?? 5000));
      setMaxWeightKg(String(current.maxWeightKg ?? 20));
      setUsdRate(String(current.usdRate ?? 1550));
      setGbpRate(String(current.gbpRate ?? 1980));
      setEurRate(String(current.eurRate ?? 1680));
      setNote(current.note);
      setUpdatedAt(current.updatedAt);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadSettings();
  }, [loadSettings]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);

    const parsedEnugu = Math.round(Number(enuguFee));
    const parsedNigeria = Math.round(Number(nigeriaFee));
    const parsedOutside = Math.round(Number(outsideAfricaFee));
    const parsedIncludedKg = Math.round((Number(includedWeightKg) || 0) * 100) / 100;
    const parsedEnuguKg = Math.round(Number(enuguPerKgFee) || 0);
    const parsedNigeriaKg = Math.round(Number(nigeriaPerKgFee) || 0);
    const parsedOutsideKg = Math.round(Number(outsideAfricaPerKgFee) || 0);
    const parsedMaxKg = Math.round((Number(maxWeightKg) || 0) * 100) / 100;
    const parsedUsd = Math.round(Number(usdRate) || 0);
    const parsedGbp = Math.round(Number(gbpRate) || 0);
    const parsedEur = Math.round(Number(eurRate) || 0);

    if (
      !Number.isFinite(parsedEnugu) ||
      parsedEnugu < 0 ||
      parsedEnugu > 10000000 ||
      !Number.isFinite(parsedNigeria) ||
      parsedNigeria < 0 ||
      parsedNigeria > 10000000 ||
      !Number.isFinite(parsedOutside) ||
      parsedOutside < 0 ||
      parsedOutside > 10000000
    ) {
      setFeedback({
        type: 'error',
        text: 'Enter valid base delivery prices between ₦0 and ₦10,000,000.',
      });
      return;
    }

    if (
      !Number.isFinite(parsedEnuguKg) ||
      parsedEnuguKg < 0 ||
      parsedEnuguKg > 1000000 ||
      !Number.isFinite(parsedNigeriaKg) ||
      parsedNigeriaKg < 0 ||
      parsedNigeriaKg > 1000000 ||
      !Number.isFinite(parsedOutsideKg) ||
      parsedOutsideKg < 0 ||
      parsedOutsideKg > 1000000
    ) {
      setFeedback({
        type: 'error',
        text: 'Enter valid extra per-kg fees between ₦0 and ₦1,000,000.',
      });
      return;
    }

    if (
      parsedIncludedKg < 0 ||
      parsedIncludedKg > 1000 ||
      parsedMaxKg < 0 ||
      parsedMaxKg > 10000
    ) {
      setFeedback({
        type: 'error',
        text: 'Enter valid weight limits (included weight 0–1,000 kg, max weight 0–10,000 kg).',
      });
      return;
    }

    if (
      parsedUsd < 1 ||
      parsedGbp < 1 ||
      parsedEur < 1 ||
      parsedUsd > 1000000 ||
      parsedGbp > 1000000 ||
      parsedEur > 1000000
    ) {
      setFeedback({
        type: 'error',
        text: 'Enter valid currency display rates above ₦0 (for example 1550 for USD).',
      });
      return;
    }

    setSaving(true);
    try {
      await saveDeliverySettings(
        {
          enuguFee: parsedEnugu,
          nigeriaFee: parsedNigeria,
          outsideAfricaFee: parsedOutside,
          includedWeightKg: parsedIncludedKg,
          enuguPerKgFee: parsedEnuguKg,
          nigeriaPerKgFee: parsedNigeriaKg,
          outsideAfricaPerKgFee: parsedOutsideKg,
          maxWeightKg: parsedMaxKg,
          usdRate: parsedUsd,
          gbpRate: parsedGbp,
          eurRate: parsedEur,
          note: note.trim(),
        },
        user.uid
      );
      await loadSettings();
      await onSettingsChanged();
      setFeedback({
        type: 'success',
        text: 'Delivery rates, weight limits, and currency display rates saved live.',
      });
    } catch (err: unknown) {
      setFeedback({
        type: 'error',
        text:
          err instanceof Error
            ? err.message
            : 'Could not save delivery settings right now.',
      });
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <div className="mt-8 rounded-lg border border-frame bg-panel px-6 py-12 text-center text-sm text-fg-muted">
        Loading delivery rates...
      </div>
    );
  }

  const previewSettings: DeliverySettings = {
    enuguFee: Math.max(0, Math.round(Number(enuguFee) || 0)),
    nigeriaFee: Math.max(0, Math.round(Number(nigeriaFee) || 0)),
    outsideAfricaFee: Math.max(0, Math.round(Number(outsideAfricaFee) || 0)),
    includedWeightKg: Math.max(0, Number(includedWeightKg) || 0),
    enuguPerKgFee: Math.max(0, Math.round(Number(enuguPerKgFee) || 0)),
    nigeriaPerKgFee: Math.max(0, Math.round(Number(nigeriaPerKgFee) || 0)),
    outsideAfricaPerKgFee: Math.max(0, Math.round(Number(outsideAfricaPerKgFee) || 0)),
    maxWeightKg: Math.max(0, Number(maxWeightKg) || 0),
    note: note.trim(),
  };

  const sampleWeights = [1, 5, 12];

  return (
    <div className="mt-8 grid grid-cols-1 gap-8 lg:grid-cols-12">
      <div className="lg:col-span-7">
        <form
          onSubmit={handleSubmit}
          className="space-y-6 rounded-lg border border-frame bg-panel p-6"
        >
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-frame pb-4">
            <div>
              <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-accent-gold">
                <Truck className="h-4 w-4" aria-hidden="true" />
                <span>Delivery, Weight &amp; Currency Settings</span>
              </div>
              <p className="mt-1 text-xs text-fg-muted">
                Digital-only orders always ship for ₦0. Physical orders use the
                base fee below, plus extra per-kg fees if they weigh more than your
                included weight.
              </p>
            </div>
            {updatedAt && (
              <span className="font-mono text-[11px] text-fg-muted">
                Updated {updatedAt}
              </span>
            )}
          </div>

          {feedback && (
            <div
              role={feedback.type === 'error' ? 'alert' : 'status'}
              className={`flex items-start gap-2 rounded-md border px-3.5 py-2.5 text-xs ${
                feedback.type === 'error'
                  ? 'border-red-400/50 bg-red-500/10 text-fg'
                  : 'border-accent-gold/50 bg-accent-gold/10 text-fg'
              }`}
            >
              {feedback.type === 'error' ? (
                <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-red-400" aria-hidden="true" />
              ) : (
                <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-accent-gold" aria-hidden="true" />
              )}
              <span>{feedback.text}</span>
            </div>
          )}

          {/* Zone Base Fees + Extra Per Kg */}
          <div className="space-y-4">
            <div className="rounded-md border border-frame bg-canvas p-4">
              <div className="flex items-center gap-2 text-sm font-semibold text-fg">
                <MapPin className="h-4 w-4 text-accent-gold" aria-hidden="true" />
                <span>Within Enugu State</span>
              </div>
              <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label htmlFor="fee-enugu" className="block text-[11px] font-medium text-fg-muted">
                    Base Fee (₦ NGN)
                  </label>
                  <input
                    id="fee-enugu"
                    type="number"
                    required
                    min={0}
                    max={10000000}
                    value={enuguFee}
                    onChange={(e) => setEnuguFee(e.target.value)}
                    className="mt-1 min-h-[42px] w-full rounded-md border border-frame bg-panel px-3 py-2 text-base font-bold text-fg tabular-nums focus:border-accent-gold focus:outline-none"
                  />
                </div>
                <div>
                  <label htmlFor="perkg-enugu" className="block text-[11px] font-medium text-fg-muted">
                    Extra per kg (₦)
                  </label>
                  <input
                    id="perkg-enugu"
                    type="number"
                    min={0}
                    max={1000000}
                    value={enuguPerKgFee}
                    onChange={(e) => setEnuguPerKgFee(e.target.value)}
                    className="mt-1 min-h-[42px] w-full rounded-md border border-frame bg-panel px-3 py-2 text-base font-bold text-fg tabular-nums focus:border-accent-gold focus:outline-none"
                  />
                </div>
              </div>
            </div>

            <div className="rounded-md border border-frame bg-canvas p-4">
              <div className="flex items-center gap-2 text-sm font-semibold text-fg">
                <Truck className="h-4 w-4 text-accent-blue" aria-hidden="true" />
                <span>Within Nigeria (Other States)</span>
              </div>
              <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label htmlFor="fee-nigeria" className="block text-[11px] font-medium text-fg-muted">
                    Base Fee (₦ NGN)
                  </label>
                  <input
                    id="fee-nigeria"
                    type="number"
                    required
                    min={0}
                    max={10000000}
                    value={nigeriaFee}
                    onChange={(e) => setNigeriaFee(e.target.value)}
                    className="mt-1 min-h-[42px] w-full rounded-md border border-frame bg-panel px-3 py-2 text-base font-bold text-fg tabular-nums focus:border-accent-gold focus:outline-none"
                  />
                </div>
                <div>
                  <label htmlFor="perkg-nigeria" className="block text-[11px] font-medium text-fg-muted">
                    Extra per kg (₦)
                  </label>
                  <input
                    id="perkg-nigeria"
                    type="number"
                    min={0}
                    max={1000000}
                    value={nigeriaPerKgFee}
                    onChange={(e) => setNigeriaPerKgFee(e.target.value)}
                    className="mt-1 min-h-[42px] w-full rounded-md border border-frame bg-panel px-3 py-2 text-base font-bold text-fg tabular-nums focus:border-accent-gold focus:outline-none"
                  />
                </div>
              </div>
            </div>

            <div className="rounded-md border border-frame bg-canvas p-4">
              <div className="flex items-center gap-2 text-sm font-semibold text-fg">
                <Globe className="h-4 w-4 text-accent-gold" aria-hidden="true" />
                <span>Outside Africa (International)</span>
              </div>
              <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label htmlFor="fee-outside-africa" className="block text-[11px] font-medium text-fg-muted">
                    Base Fee (₦ NGN)
                  </label>
                  <input
                    id="fee-outside-africa"
                    type="number"
                    required
                    min={0}
                    max={10000000}
                    value={outsideAfricaFee}
                    onChange={(e) => setOutsideAfricaFee(e.target.value)}
                    className="mt-1 min-h-[42px] w-full rounded-md border border-frame bg-panel px-3 py-2 text-base font-bold text-fg tabular-nums focus:border-accent-gold focus:outline-none"
                  />
                </div>
                <div>
                  <label htmlFor="perkg-outside" className="block text-[11px] font-medium text-fg-muted">
                    Extra per kg (₦)
                  </label>
                  <input
                    id="perkg-outside"
                    type="number"
                    min={0}
                    max={1000000}
                    value={outsideAfricaPerKgFee}
                    onChange={(e) => setOutsideAfricaPerKgFee(e.target.value)}
                    className="mt-1 min-h-[42px] w-full rounded-md border border-frame bg-panel px-3 py-2 text-base font-bold text-fg tabular-nums focus:border-accent-gold focus:outline-none"
                  />
                </div>
              </div>
            </div>

            {/* Weight Rules */}
            <div className="rounded-md border border-accent-gold/40 bg-accent-gold/5 p-4">
              <div className="flex items-center gap-2 text-sm font-semibold text-fg">
                <Scale className="h-4 w-4 text-accent-gold" aria-hidden="true" />
                <span>Weight Limits</span>
              </div>
              <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label htmlFor="included-weight" className="block text-[11px] font-medium text-fg">
                    Included Weight (kg)
                  </label>
                  <input
                    id="included-weight"
                    type="number"
                    min={0}
                    max={1000}
                    step="0.5"
                    value={includedWeightKg}
                    onChange={(e) => setIncludedWeightKg(e.target.value)}
                    className="mt-1 min-h-[42px] w-full rounded-md border border-frame bg-panel px-3 py-2 text-sm font-bold text-fg tabular-nums focus:border-accent-gold focus:outline-none"
                  />
                  <p className="mt-1 text-[11px] text-fg-muted">
                    Orders up to this weight pay only the Base Fee.
                  </p>
                </div>
                <div>
                  <label htmlFor="max-weight" className="block text-[11px] font-medium text-fg">
                    Max Weight Before Custom Quote (kg)
                  </label>
                  <input
                    id="max-weight"
                    type="number"
                    min={0}
                    max={10000}
                    step="0.5"
                    value={maxWeightKg}
                    onChange={(e) => setMaxWeightKg(e.target.value)}
                    className="mt-1 min-h-[42px] w-full rounded-md border border-frame bg-panel px-3 py-2 text-sm font-bold text-fg tabular-nums focus:border-accent-gold focus:outline-none"
                  />
                  <p className="mt-1 text-[11px] text-fg-muted">
                    Above this weight, buyers are asked to message you for a quote.
                    Enter 0 for no limit.
                  </p>
                </div>
              </div>
            </div>

            {/* Multi-Currency Display Rates */}
            <div className="rounded-md border border-frame bg-canvas p-4">
              <div className="flex items-center gap-2 text-sm font-semibold text-fg">
                <Coins className="h-4 w-4 text-accent-gold" aria-hidden="true" />
                <span>Multi-Currency Display Rates (Estimated Only)</span>
              </div>
              <p className="mt-1 text-[11px] leading-relaxed text-fg-muted">
                International visitors can preview prices in USD, GBP, or EUR. You
                still <strong className="text-fg">get paid in Nigerian Naira (₦)</strong>{' '}
                at checkout. Set how many Naira equals 1 unit of each currency:
              </p>
              <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div>
                  <label htmlFor="rate-usd" className="block text-[11px] font-medium text-fg-muted">
                    ₦ per 1 USD ($)
                  </label>
                  <input
                    id="rate-usd"
                    type="number"
                    min={1}
                    max={1000000}
                    value={usdRate}
                    onChange={(e) => setUsdRate(e.target.value)}
                    className="mt-1 min-h-[40px] w-full rounded-md border border-frame bg-panel px-3 py-1.5 text-sm font-bold text-fg tabular-nums focus:border-accent-gold focus:outline-none"
                  />
                </div>
                <div>
                  <label htmlFor="rate-gbp" className="block text-[11px] font-medium text-fg-muted">
                    ₦ per 1 GBP (£)
                  </label>
                  <input
                    id="rate-gbp"
                    type="number"
                    min={1}
                    max={1000000}
                    value={gbpRate}
                    onChange={(e) => setGbpRate(e.target.value)}
                    className="mt-1 min-h-[40px] w-full rounded-md border border-frame bg-panel px-3 py-1.5 text-sm font-bold text-fg tabular-nums focus:border-accent-gold focus:outline-none"
                  />
                </div>
                <div>
                  <label htmlFor="rate-eur" className="block text-[11px] font-medium text-fg-muted">
                    ₦ per 1 EUR (€)
                  </label>
                  <input
                    id="rate-eur"
                    type="number"
                    min={1}
                    max={1000000}
                    value={eurRate}
                    onChange={(e) => setEurRate(e.target.value)}
                    className="mt-1 min-h-[40px] w-full rounded-md border border-frame bg-panel px-3 py-1.5 text-sm font-bold text-fg tabular-nums focus:border-accent-gold focus:outline-none"
                  />
                </div>
              </div>
            </div>

            <div>
              <label
                htmlFor="fee-note"
                className="block text-xs font-medium text-fg"
              >
                Optional Delivery Note Shown at Checkout
              </label>
              <input
                id="fee-note"
                type="text"
                maxLength={240}
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="e.g. Enugu dispatches in 24–48 hrs; outside Nigeria ships via courier."
                className="mt-1.5 min-h-[42px] w-full rounded-md border border-frame bg-canvas px-3.5 py-2 text-xs text-fg placeholder:text-fg-muted/60 focus:border-accent-gold focus:outline-none"
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={saving}
            className="inline-flex min-h-[44px] w-full items-center justify-center rounded-md bg-cta px-6 py-2.5 text-sm font-semibold text-cta-ink transition-colors hover:bg-cta-hover disabled:opacity-50 cursor-pointer"
          >
            {saving ? 'Saving...' : 'Save Delivery & Currency Settings'}
          </button>
        </form>
      </div>

      <div className="space-y-6 lg:col-span-5">
        <div className="rounded-lg border border-accent-gold/60 bg-panel p-6">
          <p className="font-mono text-[11px] font-bold uppercase tracking-widest text-accent-gold">
            Live Example Calculator
          </p>
          <h3 className="mt-2 font-serif text-2xl font-semibold text-fg">
            How Checkout Calculates Shipping
          </h3>
          <p className="mt-1 text-xs text-fg-muted">
            Base fee covers up to{' '}
            <strong className="text-fg">{previewSettings.includedWeightKg} kg</strong>.
            {(previewSettings.maxWeightKg ?? 0) > 0
              ? ` Orders above ${previewSettings.maxWeightKg} kg require a custom quote.`
              : ' No maximum weight cap set.'}
          </p>

          <div className="mt-5 space-y-4">
            {sampleWeights.map((kg) => {
              const enugu = computeShippingQuote('enugu', kg, previewSettings);
              const ng = computeShippingQuote('nigeria', kg, previewSettings);
              const intl = computeShippingQuote('outside_africa', kg, previewSettings);
              return (
                <div
                  key={kg}
                  className="rounded-md border border-frame bg-canvas p-3.5 text-xs"
                >
                  <p className="font-bold text-fg">
                    Example: {kg} kg order
                    {kg > (previewSettings.includedWeightKg ?? 0)
                      ? ` (${Math.ceil(kg - (previewSettings.includedWeightKg ?? 0))} kg extra)`
                      : ' (within base fee)'}
                  </p>
                  <div className="mt-2 space-y-1 text-fg-muted">
                    <div className="flex justify-between">
                      <span>Enugu State</span>
                      <span className="font-semibold text-accent-gold tabular-nums">
                        {formatNaira(enugu.totalFee)}
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span>Within Nigeria</span>
                      <span className="font-semibold text-accent-gold tabular-nums">
                        {formatNaira(ng.totalFee)}
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span>Outside Africa</span>
                      <span className="font-semibold text-accent-gold tabular-nums">
                        {formatNaira(intl.totalFee)}
                      </span>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          {note.trim() && (
            <p className="mt-4 rounded-md border border-frame bg-canvas px-3.5 py-2.5 text-xs text-fg-muted">
              {note.trim()}
            </p>
          )}
          <p className="mt-4 text-xs text-fg-muted">
            Flutterwave always verifies and charges the latest saved Naira amount
            on the server.
          </p>
        </div>
      </div>
    </div>
  );
}
