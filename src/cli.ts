#!/usr/bin/env node
import { computeIsinCheckDigit, isValidIsin, normalizeIsin } from './isin.js';
import { simulateWealthTrajectory, type EtfWrapperSpec } from './tax-drag.js';

function getFlagValue(args: string[], flag: string): string | undefined {
  const idx = args.indexOf(flag);
  if (idx === -1 || idx + 1 >= args.length) return undefined;
  return args[idx + 1];
}

function getNumberFlag(args: string[], flag: string, fallback: number): number {
  const raw = getFlagValue(args, flag);
  if (raw === undefined) return fallback;
  const parsed = Number(raw);
  if (!Number.isFinite(parsed)) {
    throw new Error(`Invalid numeric value for ${flag}: ${raw}`);
  }
  return parsed;
}

function formatUsd(value: number): string {
  return `$${Math.round(value).toLocaleString('en-US')}`;
}

function formatPct(value: number, decimals = 2): string {
  return `${value.toFixed(decimals)}%`;
}

function padRight(value: string, width: number): string {
  return value.length >= width ? value : value + ' '.repeat(width - value.length);
}

function padLeft(value: string, width: number): string {
  return value.length >= width ? value : ' '.repeat(width - value.length) + value;
}

function printHelp(): void {
  console.log(`cross-border-etf-tax-math CLI (etf-tax-math)

Usage:
  etf-tax-math [options]
  etf-tax-math --isin <12-char-ISIN-or-11-char-prefix>

Options:
  --initial <usd>        Initial lump sum in USD (default: 50000)
  --monthly <usd>        Monthly contribution in USD (default: 1000)
  --years <int>          Investment horizon in years, 1-40 (default: 20)
  --return <pct>         Gross annual total return % (default: 8.0)
  --yield <pct>          Gross annual dividend yield % (default: 1.5)
  --us-weight <pct>      US equity sleeve weight % (default: 100)
  --us-wht <pct>         Investor US L2 WHT rate % (default: 30)
  --local-tax <pct>      Optional local personal dividend tax % (default: 0)
  --non-us-wht <pct>     Foreign L1 WHT on ex-US equities % (default: 12)
  --us-ter <pct>         US 40-Act ETF TER % (default: 0.03)
  --ie-ter <pct>         Irish Physical UCITS TER % (default: 0.07)
  --swap-ter <pct>       Irish Swap UCITS TER % (default: 0.05)
  --swap-spread <pct>    Irish Swap UCITS swap spread % (default: 0.00)
  --isin <code>          Validate an ISO-6166 ISIN (or compute check digit for 11-char prefix)
  --help                 Show this help message
`);
}

function main(): void {
  const args = process.argv.slice(2);

  if (args.includes('--help') || args.includes('-h')) {
    printHelp();
    return;
  }

  const isinArg = getFlagValue(args, '--isin');
  if (isinArg !== undefined) {
    const normalized = normalizeIsin(isinArg);
    if (normalized.length === 11) {
      const check = computeIsinCheckDigit(normalized);
      console.log(`ISIN prefix: ${normalized} -> check digit: ${check} (${normalized}${check})`);
      return;
    }
    const valid = isValidIsin(normalized);
    console.log(`ISIN ${normalized}: ${valid ? 'VALID (ISO-6166)' : 'INVALID checksum/format'}`);
    if (!valid) {
      process.exitCode = 1;
    }
    return;
  }

  const initialUsd = getNumberFlag(args, '--initial', 50_000);
  const monthlyContributionUsd = getNumberFlag(args, '--monthly', 1_000);
  const horizonYears = getNumberFlag(args, '--years', 20);
  const grossTotalReturnPct = getNumberFlag(args, '--return', 8.0);
  const grossDividendYieldPct = getNumberFlag(args, '--yield', 1.5);
  const usEquityWeightPct = getNumberFlag(args, '--us-weight', 100);
  const usL2WithholdingPct = getNumberFlag(args, '--us-wht', 30);
  const localDividendTaxPct = getNumberFlag(args, '--local-tax', 0);
  const nonUsL1WithholdingPct = getNumberFlag(args, '--non-us-wht', 12);
  const usTerPct = getNumberFlag(args, '--us-ter', 0.03);
  const ieTerPct = getNumberFlag(args, '--ie-ter', 0.07);
  const swapTerPct = getNumberFlag(args, '--swap-ter', 0.05);
  const swapSpreadPct = getNumberFlag(args, '--swap-spread', 0.0);

  const wrappers: EtfWrapperSpec[] = [
    { id: 'US 40-Act ETF', domicile: 'US', terPct: usTerPct },
    { id: 'Irish Physical UCITS', domicile: 'IE', terPct: ieTerPct },
    {
      id: 'Irish Swap UCITS (§871m)',
      domicile: 'IE',
      terPct: swapTerPct,
      swapSpreadPct,
      irc871mExempt: true,
      isSyntheticReplication: true
    }
  ];

  const simParams = {
    initialUsd,
    monthlyContributionUsd,
    horizonYears,
    grossTotalReturnPct,
    grossDividendYieldPct,
    usEquityWeightPct,
    usL2WithholdingPct,
    localDividendTaxPct,
    nonUsL1WithholdingPct
  };

  console.log(
    `Cross-Border ETF Tax-Drag Comparison (${horizonYears} yrs | ${formatUsd(initialUsd)} + ${formatUsd(monthlyContributionUsd)}/mo | Return ${formatPct(grossTotalReturnPct, 1)} | Yield ${formatPct(grossDividendYieldPct, 2)} | US wt ${formatPct(usEquityWeightPct, 0)} | US L2 WHT ${formatPct(usL2WithholdingPct, 0)} | Local tax ${formatPct(localDividendTaxPct, 0)})`
  );
  console.log('');

  const header =
    padRight('Structure', 26) +
    padLeft('Fee/yr', 9) +
    padLeft('Tax/yr', 9) +
    padLeft('Net CAGR', 10) +
    padLeft('Ending Net', 14) +
    padLeft('Est. Estate Tax', 20);
  console.log(header);
  console.log('-'.repeat(header.length));

  for (const wrapper of wrappers) {
    const res = simulateWealthTrajectory(wrapper, simParams);
    const estateLabel = res.estateTaxExposed
      ? formatUsd(res.estimatedEstateTaxUsd)
      : '$0 (non-US situs)';
    console.log(
      padRight(wrapper.id ?? wrapper.domicile, 26) +
        padLeft(formatPct(res.totalFundFeePct), 9) +
        padLeft(formatPct(res.annualWhtAndDivTaxDragPct), 9) +
        padLeft(formatPct(res.effectiveNetReturnPct), 10) +
        padLeft(formatUsd(res.finalNetUsd), 14) +
        padLeft(estateLabel, 20)
    );
  }

  console.log('');
  console.log('Educational quantitative math only — not tax, legal, or investment advice.');
  console.log(
    'Interactive multi-ETF SVG simulator: https://finradarresearch.com/tools/etf-tax-calculator/'
  );
}

main();
