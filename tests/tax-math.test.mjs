import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import {
  normalizeIsin,
  isValidIsin,
  computeIsinCheckDigit,
  US_ESTATE_TAX_EXEMPTION_USD,
  estimateNonresidentUsEstateTax,
  classifyWrapperStructure,
  computeAnnualTaxLayers,
  simulateWealthTrajectory
} from '../dist/index.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const CLI_PATH = path.resolve(__dirname, '../dist/cli.js');

const approx = (actual, expected, tol = 1e-6, label = '') => {
  assert.ok(
    Math.abs(actual - expected) <= tol,
    `${label ? `${label}: ` : ''}expected ${actual} to be within ${tol} of ${expected}`
  );
};

describe('ISO-6166 ISIN validator', () => {
  it('validates well-known US, Irish, and Luxembourg ISINs', () => {
    assert.equal(isValidIsin('US9229083632'), true); // VOO
    assert.equal(isValidIsin('IE00B5BMR087'), true); // CSPX
    assert.equal(isValidIsin('IE00BK5BQT80'), true); // VWRA
    assert.equal(isValidIsin('ie00b3yxgj95'.toUpperCase()), false);
    assert.equal(isValidIsin('LU1248511575'), true); // SMARTU
    assert.equal(isValidIsin(' ie00b5bmr087 '), true);
  });

  it('rejects malformed or corrupted check digits', () => {
    assert.equal(isValidIsin('IE00B5BMR088'), false);
    assert.equal(isValidIsin('US0250728771'), false);
    assert.equal(isValidIsin('TOO_SHORT'), false);
    assert.equal(normalizeIsin('  us9229083632 '), 'US9229083632');
  });

  it('computes accurate check digits for 11-character prefixes', () => {
    assert.equal(computeIsinCheckDigit('US922908363'), '2');
    assert.equal(computeIsinCheckDigit('IE00B5BMR08'), '7');
    assert.equal(computeIsinCheckDigit('US025072877'), '3');
    assert.throws(() => computeIsinCheckDigit('BAD'));
  });
});

describe('Nonresident Alien US Estate Tax (IRC §2101–2106)', () => {
  it('shields up to $60,000 via the $13,000 unified credit', () => {
    assert.equal(US_ESTATE_TAX_EXEMPTION_USD, 60_000);
    for (const val of [-5_000, 0, 50_000, 60_000]) {
      const res = estimateNonresidentUsEstateTax(val);
      assert.equal(res.taxableExcessUsd, 0);
      assert.equal(res.estimatedTaxAfterCreditUsd, 0);
      assert.equal(res.effectiveRateOnTotalPct, 0);
    }
  });

  it('matches statutory IRC §2001(c) bracket reference vectors', () => {
    const r100k = estimateNonresidentUsEstateTax(100_000);
    approx(r100k.taxableExcessUsd, 40_000, 1e-6);
    approx(r100k.tentativeTaxUsd, 23_800, 1e-6);
    approx(r100k.estimatedTaxAfterCreditUsd, 10_800, 1e-6);

    const r250k = estimateNonresidentUsEstateTax(250_000);
    approx(r250k.estimatedTaxAfterCreditUsd, 57_800, 1e-6);

    const r1m = estimateNonresidentUsEstateTax(1_000_000);
    approx(r1m.estimatedTaxAfterCreditUsd, 332_800, 1e-6);
  });
});

describe('3-Layer Cross-Border ETF Tax-Drag Engine', () => {
  it('classifies wrapper structures deterministically', () => {
    assert.equal(classifyWrapperStructure({ domicile: 'US' }), 'US_40ACT');
    assert.equal(classifyWrapperStructure({ domicile: 'IE' }), 'UCITS_PHYS');
    assert.equal(
      classifyWrapperStructure({ domicile: 'IE', irc871mExempt: true }),
      'UCITS_SWAP'
    );
  });

  it('matches 30% non-treaty S&P 500 reference vector (y=1.5%, US=100%)', () => {
    const params = {
      grossTotalReturnPct: 8.0,
      grossDividendYieldPct: 1.5,
      usEquityWeightPct: 100,
      usL2WithholdingPct: 30,
      localDividendTaxPct: 0
    };

    const us = computeAnnualTaxLayers({ domicile: 'US', terPct: 0.03 }, params);
    const ie = computeAnnualTaxLayers({ domicile: 'IE', terPct: 0.07 }, params);
    const sw = computeAnnualTaxLayers(
      { domicile: 'IE', terPct: 0.05, swapSpreadPct: 0.0, irc871mExempt: true },
      params
    );
    const lu = computeAnnualTaxLayers({ domicile: 'LU', terPct: 0.05 }, params);

    approx(us.l2NetDividendYieldPct, 1.05, 1e-6);
    approx(us.annualWhtAndDivTaxDragPct, 0.45, 1e-6);
    approx(ie.l2NetDividendYieldPct, 1.275, 1e-6);
    approx(ie.annualWhtAndDivTaxDragPct, 0.225, 1e-6);
    approx(sw.l2NetDividendYieldPct, 1.5, 1e-6);
    approx(sw.annualWhtAndDivTaxDragPct, 0.0, 1e-6);
    approx(lu.l1UsWhtRatePct, 30, 1e-6);
    approx(lu.l2NetDividendYieldPct, 1.05, 1e-6);
  });

  it('models ex-US double withholding accurately (alpha=0, y=3.0%, non-US=12%)', () => {
    const params = {
      grossTotalReturnPct: 7.0,
      grossDividendYieldPct: 3.0,
      usEquityWeightPct: 0,
      usL2WithholdingPct: 30,
      localDividendTaxPct: 0,
      nonUsL1WithholdingPct: 12
    };
    const us = computeAnnualTaxLayers({ domicile: 'US', terPct: 0.05 }, params);
    const ie = computeAnnualTaxLayers({ domicile: 'IE', terPct: 0.15 }, params);

    approx(us.l2NetDividendYieldPct, 1.848, 1e-6);
    approx(ie.l2NetDividendYieldPct, 2.64, 1e-6);
  });

  it('handles IRC §871(h) bond portfolio interest and covered-call splits', () => {
    const bond = computeAnnualTaxLayers(
      { domicile: 'US', terPct: 0.09, incomeModel: 'bond_interest_871h' },
      {
        grossTotalReturnPct: 4.5,
        grossDividendYieldPct: 4.5,
        usEquityWeightPct: 0,
        usL2WithholdingPct: 30
      }
    );
    assert.equal(bond.l1UsWhtRatePct, 0);
    approx(bond.l2NetDividendYieldPct, 4.5, 1e-6);

    const nonExemptSynthCc = computeAnnualTaxLayers(
      {
        domicile: 'IE',
        terPct: 0.45,
        isSyntheticReplication: true,
        irc871mExempt: false,
        incomeModel: 'covered_call_split'
      },
      {
        grossTotalReturnPct: 8.0,
        grossDividendYieldPct: 9.0,
        usEquityWeightPct: 100,
        usL2WithholdingPct: 30
      }
    );
    assert.equal(nonExemptSynthCc.l1UsWhtRatePct, 30);
    // 7.5% option premium untouched + 1.5% equity dividend * 0.70 = 8.55%
    approx(nonExemptSynthCc.l2NetDividendYieldPct, 8.55, 1e-6);
  });

  it('computes monthly compounding trajectory and estate-tax crossover year', () => {
    const sim = simulateWealthTrajectory(
      { domicile: 'US', terPct: 0 },
      {
        initialUsd: 10_000,
        monthlyContributionUsd: 0,
        horizonYears: 30,
        grossTotalReturnPct: 7.0,
        grossDividendYieldPct: 0,
        usEquityWeightPct: 100,
        usL2WithholdingPct: 30
      }
    );
    assert.equal(sim.estateTaxExposed, true);
    assert.equal(sim.estateTaxCrossoverYear, 27);
    assert.equal(sim.trajectory.length, 31);

    const ieSim = simulateWealthTrajectory(
      { domicile: 'IE', terPct: 0.07 },
      {
        initialUsd: 250_000,
        monthlyContributionUsd: 0,
        horizonYears: 5,
        grossTotalReturnPct: 8.0,
        grossDividendYieldPct: 1.5,
        usEquityWeightPct: 100,
        usL2WithholdingPct: 30
      }
    );
    assert.equal(ieSim.estateTaxExposed, false);
    assert.equal(ieSim.estateTaxCrossoverYear, null);
    assert.equal(ieSim.estimatedEstateTaxUsd, 0);
  });
});

describe('CLI smoke tests', () => {
  it('prints 3-structure comparison table by default', () => {
    const out = execFileSync(process.execPath, [CLI_PATH], { encoding: 'utf8' });
    assert.match(out, /US 40-Act ETF/);
    assert.match(out, /Irish Physical UCITS/);
    assert.match(out, /Irish Swap UCITS/);
    assert.match(out, /finradarresearch\.com\/tools\/etf-tax-calculator\//);
  });

  it('validates ISIN via --isin flag and exits non-zero on invalid code', () => {
    const okOut = execFileSync(process.execPath, [CLI_PATH, '--isin', 'IE00B5BMR087'], {
      encoding: 'utf8'
    });
    assert.match(okOut, /VALID/);

    assert.throws(() => {
      execFileSync(process.execPath, [CLI_PATH, '--isin', 'IE00B5BMR088'], { encoding: 'utf8' });
    });
  });
});
