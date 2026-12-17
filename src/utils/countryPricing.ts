import type { PlanItem } from '../publicApi';

export interface CountryPricingMeta {
  code: string;
  name: string;
  flag: string;
  dialCode: string;
  currency: string;
  symbol: string;
  rateFromInr: number;
}

export const SUPPORTED_COUNTRIES: CountryPricingMeta[] = [
  { code: 'IN', name: 'India', flag: '🇮🇳', dialCode: '+91', currency: 'INR', symbol: '₹', rateFromInr: 1 },
  { code: 'US', name: 'United States', flag: '🇺🇸', dialCode: '+1', currency: 'USD', symbol: '$', rateFromInr: 1 / 55 },
  { code: 'GB', name: 'United Kingdom', flag: '🇬🇧', dialCode: '+44', currency: 'GBP', symbol: '£', rateFromInr: 1 / 70 },
  { code: 'AE', name: 'UAE / Dubai', flag: '🇦🇪', dialCode: '+971', currency: 'AED', symbol: 'AED ', rateFromInr: 1 / 16 },
  { code: 'CA', name: 'Canada', flag: '🇨🇦', dialCode: '+1', currency: 'CAD', symbol: 'CA$', rateFromInr: 1 / 42 },
  { code: 'AU', name: 'Australia', flag: '🇦🇺', dialCode: '+61', currency: 'AUD', symbol: 'A$', rateFromInr: 1 / 38 },
  { code: 'EU', name: 'Europe', flag: '🇪🇺', dialCode: '+49', currency: 'EUR', symbol: '€', rateFromInr: 1 / 62 },
  { code: 'SG', name: 'Singapore', flag: '🇸🇬', dialCode: '+65', currency: 'SGD', symbol: 'S$', rateFromInr: 1 / 44 },
];

export function getCountryMeta(code?: string): CountryPricingMeta {
  const upper = String(code || 'IN').toUpperCase();
  return SUPPORTED_COUNTRIES.find((c) => c.code === upper) || SUPPORTED_COUNTRIES[0];
}

export function parseNumericAmount(val: string | number | undefined | null): number {
  if (typeof val === 'number') return Number.isFinite(val) ? val : 0;
  const m = String(val || '').match(/[\d,]+(?:\.\d+)?/);
  return m ? Number(m[0].replace(/,/g, '')) || 0 : 0;
}

export function resolvePlanPrice(
  plan: Partial<PlanItem> | null | undefined,
  countryCode: string = 'IN'
): {
  amount: number;
  currency: string;
  symbol: string;
  display: string;
  isCustomCountryPrice: boolean;
} {
  const meta = getCountryMeta(countryCode);
  const cp = plan?.country_prices && typeof plan.country_prices === 'object' ? plan.country_prices : {};
  const explicit = cp[meta.code];

  if (explicit && Number(explicit.amount) >= 0 && meta.code !== 'IN') {
    const amt = Number(explicit.amount);
    const cur = String(explicit.currency || meta.currency).toUpperCase();
    const sym = explicit.symbol || meta.symbol;
    return {
      amount: amt,
      currency: cur,
      symbol: sym,
      display: amt === 0 ? `${sym}0` : `${sym}${amt.toLocaleString('en-US')}`,
      isCustomCountryPrice: true,
    };
  }

  const baseAmt = parseNumericAmount(plan?.price_amount);
  if (meta.code === 'IN' || baseAmt === 0) {
    return {
      amount: baseAmt,
      currency: 'INR',
      symbol: '₹',
      display: baseAmt === 0 ? `${meta.symbol}0` : (plan?.price_amount || `₹${baseAmt.toLocaleString('en-IN')}`),
      isCustomCountryPrice: false,
    };
  }

  // Automatic fallback conversion if Admin has not set an explicit override for this country yet
  const converted = Math.max(1, Math.round(baseAmt * meta.rateFromInr));
  return {
    amount: converted,
    currency: meta.currency,
    symbol: meta.symbol,
    display: `${meta.symbol}${converted.toLocaleString('en-US')}`,
    isCustomCountryPrice: false,
  };
}
