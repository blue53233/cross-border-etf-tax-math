export const US_ESTATE_TAX_EXEMPTION_USD = 60_000;
export const US_ESTATE_TAX_UNIFIED_CREDIT_USD = 13_000;

export interface EstateTaxBracket {
  readonly upper: number;
  readonly rate: number;
}

/**
 * Progressive statutory US Estate Tax schedule for Nonresident Aliens (IRC §2101 / §2001(c)).
 * Applies to US-situs gross estate BEFORE subtracting the $13,000 unified credit (IRC §2102(b)(1)),
 * which exactly shields the first $60,000 of taxable US-situs assets.
 */
export const US_NONRESIDENT_ESTATE_BRACKETS: readonly EstateTaxBracket[] = [
  { upper: 10_000, rate: 0.18 },
  { upper: 20_000, rate: 0.20 },
  { upper: 40_000, rate: 0.22 },
  { upper: 60_000, rate: 0.24 },
  { upper: 80_000, rate: 0.26 },
  { upper: 100_000, rate: 0.28 },
  { upper: 150_000, rate: 0.30 },
  { upper: 250_000, rate: 0.32 },
  { upper: 500_000, rate: 0.34 },
  { upper: 750_000, rate: 0.37 },
  { upper: 1_000_000, rate: 0.39 },
  { upper: Number.POSITIVE_INFINITY, rate: 0.40 }
];

export interface NonresidentEstateTaxEstimate {
  taxableExcessUsd: number;
  tentativeTaxUsd: number;
  estimatedTaxAfterCreditUsd: number;
  effectiveRateOnTotalPct: number;
}

export function estimateNonresidentUsEstateTax(
  usSitusValueUsd: number
): NonresidentEstateTaxEstimate {
  const value = Math.max(0, usSitusValueUsd);
  const taxableExcessUsd = Math.max(0, value - US_ESTATE_TAX_EXEMPTION_USD);
  if (taxableExcessUsd === 0) {
    return {
      taxableExcessUsd: 0,
      tentativeTaxUsd: 0,
      estimatedTaxAfterCreditUsd: 0,
      effectiveRateOnTotalPct: 0
    };
  }

  let tentativeTax = 0;
  let prevUpper = 0;
  for (const bracket of US_NONRESIDENT_ESTATE_BRACKETS) {
    if (value <= prevUpper) break;
    const slice = Math.min(value, bracket.upper) - prevUpper;
    tentativeTax += slice * bracket.rate;
    prevUpper = bracket.upper;
  }

  const afterCredit = Math.max(0, tentativeTax - US_ESTATE_TAX_UNIFIED_CREDIT_USD);
  return {
    taxableExcessUsd,
    tentativeTaxUsd: tentativeTax,
    estimatedTaxAfterCreditUsd: afterCredit,
    effectiveRateOnTotalPct: value > 0 ? (afterCredit / value) * 100 : 0
  };
}
