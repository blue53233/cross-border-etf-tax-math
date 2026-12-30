# cross-border-etf-tax-math

Zero-dependency TypeScript reference engine & CLI for **3-layer cross-border ETF dividend withholding** (`US 40-Act` vs `Irish Physical UCITS` vs `IRC §871(m) Swap UCITS`), **nonresident alien US estate-tax exposure** (`IRC §2101–2106`), and **ISO-6166 ISIN checksum validation**.

## Why This Library Exists

Headline expense ratios (TER) regularly mislead international investors buying US-equity or global ETFs across borders. Total ongoing ownership drag breaks down into three distinct structural layers:

1. **L1 — Fund-Level Withholding Tax**: Paid inside the ETF before dividends reach the investor (`0%` for US 40-Act ETFs on US stocks, `15%` for Irish physical UCITS under the US–Ireland treaty, `30%` for non-treaty Luxembourg physical funds on US stocks, and `0%` for qualified broad-index unfunded swap UCITS under **IRC §871(m)**).
2. **L2 — Outbound & Investor-Level Withholding**: US-domiciled ETFs withhold `30%` statutory non-treaty tax (or `15%` under standard W-8BEN treaties) on outbound equity distributions. Irish and Luxembourg UCITS ETFs levy `0%` outbound withholding on non-resident holders.
3. **L3 — US Estate-Tax Situs Exposure (`IRC §2101–2106`)**: Direct US-domiciled ETF shares held by nonresident aliens are US-situs assets subject to IRS Form 706-NA reporting above the `$60,000` threshold shielded by the `$13,000` unified credit. Non-US UCITS funds carry `$0` US-situs exposure.

## Mathematical Formulation

Let:
- $r_{\text{total}}$ = gross annual total return, $y_{\text{gross}}$ = gross annual dividend yield
- $\alpha_{\text{US}} \in [0,1]$ = US equity sleeve weight
- $w_{\text{L1,US}}$ = fund-level US dividend withholding (`0%` US 40-Act / `15%` IE Physical / `30%` LU Physical / `0%` §871(m) Swap)
- $w_{\text{nonUS}}$ = weighted-average foreign L1 withholding on ex-US equities (default `12%`)
- $w_{\text{L2,US}}$ = outbound US dividend withholding on US-domiciled ETFs (`30%` non-treaty / `15%` W-8BEN / `0%` exempt wrapper; `0%` for non-US UCITS)
- $t_{\text{local}}$ = user-supplied personal dividend tax rate (`0%–50%`)

For standard equity funds:

$$y_{\text{L1}} = y_{\text{gross}} \cdot \bigl(\alpha_{\text{US}}(1 - w_{\text{L1,US}}) + (1 - \alpha_{\text{US}})(1 - w_{\text{nonUS}})\bigr)$$

$$y_{\text{net}} = y_{\text{L1}} \cdot (1 - w_{\text{L2,US}}) \cdot (1 - t_{\text{local}})$$

$$r_{\text{net}} = (r_{\text{total}} - y_{\text{gross}}) + y_{\text{net}} - (\text{TER} + \text{SwapSpread})$$

- **Ex-US Double Withholding**: When $\alpha_{\text{US}} = 0$, routing foreign stocks through a US-domiciled ETF yields effective cumulative withholding $1 - (1 - w_{\text{nonUS}})(1 - w_{\text{L2,US}})$ (e.g., `1 - 0.88 × 0.70 = 38.4%` at `30%` non-treaty).
- **Portfolio Interest (`IRC §871(h)`)**: Qualifying bond and US Treasury interest sets `incomeModel: 'bond_interest_871h'`, bypassing equity dividend withholding layers while retaining US-situs estate-tax flagging for US-domiciled funds.
- **No Double-Counting**: Historical `Tracking Difference` already embeds TER and L1 withholding drag, so this engine **never** subtracts `Tracking Difference` alongside `TER + L1 WHT`.

## Quick Start & CLI Usage

Requires Node.js 20+. Zero runtime dependencies.

```bash
npm install
npm run build
npm test

# Compare US 40-Act vs Irish Physical vs Irish Swap (§871m) for a 30% non-treaty investor
node dist/cli.js --initial 50000 --monthly 1000 --years 20 --return 8.0 --yield 1.5 --us-wht 30

# Validate an ISO-6166 ISIN (or compute the check digit for an 11-char prefix)
node dist/cli.js --isin IE00B5BMR087
node dist/cli.js --isin US025072877
```

## TypeScript Programmatic API

```ts
import {
  computeAnnualTaxLayers,
  simulateWealthTrajectory,
  estimateNonresidentUsEstateTax,
  isValidIsin
} from 'cross-border-etf-tax-math';

const result = computeAnnualTaxLayers(
  { domicile: 'IE', terPct: 0.07 },
  {
    grossTotalReturnPct: 8.0,
    grossDividendYieldPct: 1.5,
    usEquityWeightPct: 100,
    usL2WithholdingPct: 30,
    localDividendTaxPct: 0
  }
);

const sim = simulateWealthTrajectory(
  { domicile: 'US', terPct: 0.03 },
  {
    initialUsd: 50_000,
    monthlyContributionUsd: 1_000,
    horizonYears: 20,
    grossTotalReturnPct: 8.0,
    grossDividendYieldPct: 1.5,
    usEquityWeightPct: 100,
    usL2WithholdingPct: 30
  }
);

const estateTax = estimateNonresidentUsEstateTax(250_000); // $57,800 after $13,000 credit
const valid = isValidIsin('IE00B5BMR087'); // true
```

## Interactive Web Tools & Methodology

This open-source math package powers the calculation engine behind [FinRadar Research](https://finradarresearch.com/). Explore the full reference documentation and browser tools:

- [Interactive 3-Layer ETF Tax-Drag & US Estate-Tax Calculator](https://finradarresearch.com/tools/etf-tax-calculator/)
- [US-to-UCITS ETF Equivalent Finder](https://finradarresearch.com/tools/ucits-finder/)
- [FinRadar Research — Quantitative Methodology](https://finradarresearch.com/about-methodology/)

## Scope & Disclaimer

Educational quantitative software only. Nothing in this repository constitutes personalized tax, legal, or investment advice. Country-specific personal income, dividend, and capital-gains tax brackets change annually and are intentionally excluded; local tax rates are modeled strictly as user-supplied input parameters. Licensed under the [MIT License](./LICENSE).
