export {
  normalizeIsin,
  isValidIsin,
  computeIsinCheckDigit
} from './isin.js';

export {
  US_ESTATE_TAX_EXEMPTION_USD,
  US_ESTATE_TAX_UNIFIED_CREDIT_USD,
  US_NONRESIDENT_ESTATE_BRACKETS,
  estimateNonresidentUsEstateTax
} from './estate-tax.js';
export type {
  EstateTaxBracket,
  NonresidentEstateTaxEstimate
} from './estate-tax.js';

export {
  NON_US_L1_WHT_DEFAULT,
  IRISH_US_L1_WHT_RATE,
  LUX_PHYS_US_L1_WHT_RATE,
  COVERED_CALL_EQUITY_DIV_CAP_PCT,
  classifyWrapperStructure,
  computeAnnualTaxLayers,
  simulateWealthTrajectory
} from './tax-drag.js';
export type {
  WrapperDomicile,
  EtfStructureType,
  IncomeModelType,
  EtfWrapperSpec,
  AnnualTaxLayerParams,
  AnnualTaxLayerResult,
  WealthSimulationParams,
  AnnualTrajectoryPoint,
  WealthSimulationResult
} from './tax-drag.js';
