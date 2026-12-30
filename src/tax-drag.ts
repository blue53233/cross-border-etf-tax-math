import {
  US_ESTATE_TAX_EXEMPTION_USD,
  estimateNonresidentUsEstateTax
} from './estate-tax.js';

export const NON_US_L1_WHT_DEFAULT = 0.12;
export const IRISH_US_L1_WHT_RATE = 0.15;
export const LUX_PHYS_US_L1_WHT_RATE = 0.30;
export const COVERED_CALL_EQUITY_DIV_CAP_PCT = 1.5;

export type WrapperDomicile = 'US' | 'IE' | 'LU';
export type EtfStructureType = 'US_40ACT' | 'UCITS_PHYS' | 'UCITS_SWAP';
export type IncomeModelType = 'equity_dividend' | 'bond_interest_871h' | 'covered_call_split';

export interface EtfWrapperSpec {
  id?: string;
  domicile: WrapperDomicile;
  terPct: number;
  swapSpreadPct?: number;
  /** True for qualified broad-index unfunded synthetic swap UCITS under IRC §871(m). */
  irc871mExempt?: boolean;
  /** True when synthetic swap/ELN is NOT §871(m) exempt (e.g., synthetic covered-call UCITS). */
  isSyntheticReplication?: boolean;
  /** Defaults to 'equity_dividend'. Use 'bond_interest_871h' for qualifying bond/Treasury funds, or 'covered_call_split' for ELN/option-income funds. */
  incomeModel?: IncomeModelType;
}

export interface AnnualTaxLayerParams {
  grossTotalReturnPct: number;
  grossDividendYieldPct: number;
  usEquityWeightPct: number;
  /** Outbound US L2 dividend WHT rate for non-US investors (e.g., 30 statutory, 15 W-8BEN treaty, 0 exempt pension). */
  usL2WithholdingPct: number;
  /** Optional investor-country personal dividend tax rate (0–50). */
  localDividendTaxPct?: number;
  /** Weighted-average foreign L1 WHT on non-US equities (defaults to 12%). */
  nonUsL1WithholdingPct?: number;
}

export interface AnnualTaxLayerResult {
  structure: EtfStructureType;
  incomeModel: IncomeModelType;
  l1UsWhtRatePct: number;
  l1NetDividendYieldPct: number;
  l2NetDividendYieldPct: number;
  totalFundFeePct: number;
  annualWhtAndDivTaxDragPct: number;
  annualTotalDragPct: number;
  effectiveNetReturnPct: number;
}

export interface WealthSimulationParams extends AnnualTaxLayerParams {
  initialUsd: number;
  monthlyContributionUsd: number;
  horizonYears: number;
}

export interface AnnualTrajectoryPoint {
  year: number;
  grossBenchmarkUsd: number;
  netBalanceUsd: number;
  totalContributedUsd: number;
}

export interface WealthSimulationResult extends AnnualTaxLayerResult {
  id?: string;
  domicile: WrapperDomicile;
  terPct: number;
  swapSpreadPct: number;
  finalGrossUsd: number;
  finalNetUsd: number;
  totalContributedUsd: number;
  totalDragUsd: number;
  feeDragUsd: number;
  taxDragUsd: number;
  estateTaxExposed: boolean;
  estateTaxCrossoverYear: number | null;
  estateTaxExcessUsd: number;
  estimatedEstateTaxUsd: number;
  trajectory: AnnualTrajectoryPoint[];
}

export function classifyWrapperStructure(
  spec: Pick<EtfWrapperSpec, 'domicile' | 'irc871mExempt'>
): EtfStructureType {
  if (spec.domicile === 'US') return 'US_40ACT';
  if (spec.irc871mExempt === true) return 'UCITS_SWAP';
  return 'UCITS_PHYS';
}

/**
 * Computes annual 3-layer net dividend & fee metrics for one ETF wrapper.
 * Strictly avoids subtracting historical tracking difference alongside TER + L1 WHT.
 */
export function computeAnnualTaxLayers(
  spec: EtfWrapperSpec,
  params: AnnualTaxLayerParams
): AnnualTaxLayerResult {
  const structure = classifyWrapperStructure(spec);
  const incomeModel: IncomeModelType = spec.incomeModel ?? 'equity_dividend';
  const rTotal = params.grossTotalReturnPct / 100;
  const yGross = params.grossDividendYieldPct / 100;
  const alphaUs = Math.min(1, Math.max(0, params.usEquityWeightPct / 100));
  const wNonUs = (params.nonUsL1WithholdingPct ?? NON_US_L1_WHT_DEFAULT * 100) / 100;
  const wUsL2 = Math.min(0.3, Math.max(0, params.usL2WithholdingPct / 100));
  const tLocal = Math.min(0.5, Math.max(0, (params.localDividendTaxPct ?? 0) / 100));

  const isBondOrCash = incomeModel === 'bond_interest_871h';
  const isCoveredCall = incomeModel === 'covered_call_split';
  const isNonExemptSynthetic =
    spec.domicile !== 'US' &&
    spec.isSyntheticReplication === true &&
    spec.irc871mExempt !== true;

  let l1UsWht = 0;
  if (isBondOrCash || structure === 'US_40ACT' || structure === 'UCITS_SWAP') {
    l1UsWht = 0;
  } else if (isNonExemptSynthetic && isCoveredCall) {
    l1UsWht = 0.30;
  } else if (spec.domicile === 'IE') {
    l1UsWht = IRISH_US_L1_WHT_RATE;
  } else {
    l1UsWht = LUX_PHYS_US_L1_WHT_RATE;
  }

  let yL1: number;
  if (isBondOrCash) {
    yL1 = yGross;
  } else if (isCoveredCall) {
    const yEq = Math.min(yGross, COVERED_CALL_EQUITY_DIV_CAP_PCT / 100);
    const yOpt = Math.max(0, yGross - yEq);
    yL1 = yOpt + yEq * (alphaUs * (1 - l1UsWht) + (1 - alphaUs) * (1 - wNonUs));
  } else {
    yL1 = yGross * (alphaUs * (1 - l1UsWht) + (1 - alphaUs) * (1 - wNonUs));
  }

  const l2OutboundWht = isBondOrCash ? 0 : structure === 'US_40ACT' ? wUsL2 : 0;
  const yNet = yL1 * (1 - l2OutboundWht) * (1 - tLocal);

  const ter = spec.terPct / 100;
  const swapSpread = (spec.swapSpreadPct ?? 0) / 100;
  const totalFee = ter + swapSpread;
  const priceAppreciation = rTotal - yGross;

  const rNet = priceAppreciation + yNet - totalFee;
  const annualTaxDrag = yGross - yNet;
  const annualTotalDrag = rTotal - rNet;

  return {
    structure,
    incomeModel,
    l1UsWhtRatePct: l1UsWht * 100,
    l1NetDividendYieldPct: yL1 * 100,
    l2NetDividendYieldPct: yNet * 100,
    totalFundFeePct: totalFee * 100,
    annualWhtAndDivTaxDragPct: annualTaxDrag * 100,
    annualTotalDragPct: annualTotalDrag * 100,
    effectiveNetReturnPct: rNet * 100
  };
}

/**
 * Full monthly compounding simulation for one ETF wrapper.
 */
export function simulateWealthTrajectory(
  spec: EtfWrapperSpec,
  params: WealthSimulationParams
): WealthSimulationResult {
  const layers = computeAnnualTaxLayers(spec, params);
  const horizonYears = Math.max(1, Math.min(40, Math.round(params.horizonYears)));
  const totalMonths = horizonYears * 12;

  const rGrossMonthly = Math.pow(Math.max(0, 1 + params.grossTotalReturnPct / 100), 1 / 12) - 1;
  const rNetMonthly = Math.pow(Math.max(0, 1 + layers.effectiveNetReturnPct / 100), 1 / 12) - 1;

  let grossBalance = Math.max(0, params.initialUsd);
  let netBalance = Math.max(0, params.initialUsd);
  let totalContributed = Math.max(0, params.initialUsd);
  const monthlyContrib = Math.max(0, params.monthlyContributionUsd);

  const trajectory: AnnualTrajectoryPoint[] = [
    {
      year: 0,
      grossBenchmarkUsd: grossBalance,
      netBalanceUsd: netBalance,
      totalContributedUsd: totalContributed
    }
  ];

  const estateTaxExposed = spec.domicile === 'US';
  let estateTaxCrossoverYear: number | null =
    estateTaxExposed && netBalance > US_ESTATE_TAX_EXEMPTION_USD ? 0 : null;

  for (let m = 1; m <= totalMonths; m += 1) {
    grossBalance = grossBalance * (1 + rGrossMonthly) + monthlyContrib;
    netBalance = netBalance * (1 + rNetMonthly) + monthlyContrib;
    totalContributed += monthlyContrib;

    if (m % 12 === 0) {
      const yr = m / 12;
      trajectory.push({
        year: yr,
        grossBenchmarkUsd: grossBalance,
        netBalanceUsd: netBalance,
        totalContributedUsd: totalContributed
      });
      if (
        estateTaxExposed &&
        estateTaxCrossoverYear === null &&
        netBalance > US_ESTATE_TAX_EXEMPTION_USD
      ) {
        estateTaxCrossoverYear = yr;
      }
    }
  }

  const totalDragUsd = Math.max(0, grossBalance - netBalance);
  const annualDrag = layers.annualTotalDragPct;
  const feeShare =
    annualDrag > 0 ? Math.max(0, Math.min(1, layers.totalFundFeePct / annualDrag)) : 0;
  const feeDragUsd = totalDragUsd * feeShare;
  const taxDragUsd = totalDragUsd - feeDragUsd;

  const estateMetrics = estateTaxExposed
    ? estimateNonresidentUsEstateTax(netBalance)
    : { taxableExcessUsd: 0, estimatedTaxAfterCreditUsd: 0 };

  return {
    id: spec.id,
    domicile: spec.domicile,
    terPct: spec.terPct,
    swapSpreadPct: spec.swapSpreadPct ?? 0,
    ...layers,
    finalGrossUsd: grossBalance,
    finalNetUsd: netBalance,
    totalContributedUsd: totalContributed,
    totalDragUsd,
    feeDragUsd,
    taxDragUsd,
    estateTaxExposed,
    estateTaxCrossoverYear,
    estateTaxExcessUsd: estateMetrics.taxableExcessUsd,
    estimatedEstateTaxUsd: estateMetrics.estimatedTaxAfterCreditUsd,
    trajectory
  };
}
