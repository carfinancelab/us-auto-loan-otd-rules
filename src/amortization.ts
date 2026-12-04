/**
 * U.S. Auto Loan Out-the-Door (OTD) Price, State Sales Tax, Trade-In Tax Credit,
 * and Extra-Principal Amortization Engine
 *
 * Zero-dependency pure TypeScript compatible with Node 22.6+ / Node 24+ / Node 26+.
 *
 * Code License: MIT
 * Data License: CC BY 4.0 (https://carfinancelab.com/)
 */

import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';

export type TradeInRule = 'full_credit' | 'no_credit' | 'capped_credit';

export interface StateAutoTaxRecord {
  slug: string;
  name: string;
  abbr: string;
  region: 'Northeast' | 'Midwest' | 'South' | 'West';
  state_base_rate_pct: number;
  avg_combined_rate_pct: number;
  local_tax_applies: boolean;
  trade_in_rule: TradeInRule;
  trade_in_cap_usd: number | null;
  max_sales_tax_cap_usd: number | null;
  rebate_taxable: boolean;
  avg_title_reg_fees_usd: number;
  special_note: string;
}

export interface UsStateAutoTaxDataset {
  schema_version: string;
  dataset_name: string;
  last_verified: string;
  coverage: {
    jurisdictions_count: number;
    full_trade_in_credit_count: number;
    capped_trade_in_credit_count: number;
    no_trade_in_credit_count: number;
  };
  states: StateAutoTaxRecord[];
}

export interface OtdTaxInput {
  vehiclePriceUsd: number;
  tradeInValueUsd?: number;
  manufacturerRebateUsd?: number;
  taxRatePercent: number;
  tradeInRule: TradeInRule;
  tradeInCapUsd?: number | null;
  maxSalesTaxCapUsd?: number | null;
  rebateTaxable: boolean;
  docFeeUsd?: number;
  titleRegFeesUsd?: number;
}

export interface OtdTaxResult {
  taxableAmountUsd: number;
  appliedTradeInCreditUsd: number;
  salesTaxDueUsd: number;
  tradeInTaxSavingsUsd: number;
  totalFeesUsd: number;
  outTheDoorPriceUsd: number;
  salesTaxCapApplied: boolean;
}

export interface AmortizationInput {
  principalUsd: number;
  aprPercent: number;
  termMonths: number;
  /** Optional recurring extra principal paid every month on top of the scheduled payment. */
  extraMonthlyPrincipalUsd?: number;
  /** Optional one-time lump-sum principal payment applied in `lumpSumMonth` (1-based). */
  lumpSumPrincipalUsd?: number;
  lumpSumMonth?: number;
}

export interface AmortizationRow {
  month: number;
  beginningBalanceUsd: number;
  scheduledPaymentUsd: number;
  interestPaidUsd: number;
  principalPaidUsd: number;
  extraPrincipalUsd: number;
  endingBalanceUsd: number;
  cumulativeInterestUsd: number;
}

export interface AmortizationResult {
  principalUsd: number;
  aprPercent: number;
  scheduledTermMonths: number;
  actualPayoffMonths: number;
  monthsSaved: number;
  scheduledMonthlyPaymentUsd: number;
  baselineTotalInterestUsd: number;
  totalInterestPaidUsd: number;
  interestSavedUsd: number;
  totalAmountPaidUsd: number;
  schedule: AmortizationRow[];
}

export interface FullAutoLoanOtdInput {
  state: StateAutoTaxRecord;
  vehiclePriceUsd: number;
  downPaymentUsd?: number;
  tradeInValueUsd?: number;
  /** Existing loan payoff owed on the traded-in vehicle (if any). */
  tradeInPayoffUsd?: number;
  manufacturerRebateUsd?: number;
  docFeeUsd?: number;
  /** Overrides `state.avg_title_reg_fees_usd` when provided. */
  titleRegFeesUsd?: number;
  /** Overrides `state.avg_combined_rate_pct` when exact ZIP-level tax rate is known. */
  customTaxRatePercent?: number;
  aprPercent: number;
  termMonths: number;
  extraMonthlyPrincipalUsd?: number;
}

export interface FullAutoLoanOtdResult {
  stateAbbr: string;
  stateName: string;
  otd: OtdTaxResult;
  netTradeInEquityUsd: number;
  financedPrincipalUsd: number;
  loan: AmortizationResult;
}

function roundCents(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

/**
 * Calculates U.S. vehicle sales tax, state trade-in tax credit savings,
 * and true Out-the-Door (OTD) cash price.
 */
export function calculateOtdSalesTax(input: OtdTaxInput): OtdTaxResult {
  const price = Math.max(0, input.vehiclePriceUsd);
  const tradeIn = Math.max(0, input.tradeInValueUsd ?? 0);
  const rebate = Math.max(0, input.manufacturerRebateUsd ?? 0);
  const rate = Math.max(0, input.taxRatePercent) / 100;
  const fees = Math.max(0, input.docFeeUsd ?? 0) + Math.max(0, input.titleRegFeesUsd ?? 0);

  const taxableBaseBeforeTrade = input.rebateTaxable ? price : Math.max(0, price - rebate);

  let appliedTradeInCredit = 0;
  if (input.tradeInRule === 'full_credit') {
    appliedTradeInCredit = Math.min(taxableBaseBeforeTrade, tradeIn);
  } else if (input.tradeInRule === 'capped_credit') {
    const cap = input.tradeInCapUsd ?? 12000;
    appliedTradeInCredit = Math.min(taxableBaseBeforeTrade, tradeIn, cap);
  }

  const taxableAmount = Math.max(0, taxableBaseBeforeTrade - appliedTradeInCredit);
  const rawTax = taxableAmount * rate;
  const rawTaxWithoutTrade = taxableBaseBeforeTrade * rate;

  const maxCap = input.maxSalesTaxCapUsd;
  const salesTaxDue = maxCap != null ? Math.min(rawTax, maxCap) : rawTax;
  const taxWithoutTrade = maxCap != null ? Math.min(rawTaxWithoutTrade, maxCap) : rawTaxWithoutTrade;
  const salesTaxCapApplied = maxCap != null && rawTax > maxCap;

  const tradeInTaxSavings = Math.max(0, taxWithoutTrade - salesTaxDue);
  // Out-the-Door price = negotiated price - rebates + sales tax + doc/title/reg fees
  // (before applying trade-in equity or cash down payment toward financing)
  const outTheDoorPrice = Math.max(0, price - rebate) + salesTaxDue + fees;

  return {
    taxableAmountUsd: roundCents(taxableAmount),
    appliedTradeInCreditUsd: roundCents(appliedTradeInCredit),
    salesTaxDueUsd: roundCents(salesTaxDue),
    tradeInTaxSavingsUsd: roundCents(tradeInTaxSavings),
    totalFeesUsd: roundCents(fees),
    outTheDoorPriceUsd: roundCents(outTheDoorPrice),
    salesTaxCapApplied,
  };
}

/**
 * Standard fixed-rate monthly auto loan payment formula:
 *   M = P * [r(1 + r)^n] / [(1 + r)^n - 1]
 * Handles 0% promotional APR cleanly.
 */
export function calculateMonthlyPayment(
  principalUsd: number,
  aprPercent: number,
  termMonths: number,
): number {
  const principal = Math.max(0, principalUsd);
  const months = Math.max(0, Math.round(termMonths));
  if (principal === 0 || months === 0) return 0;

  const monthlyRate = Math.max(0, aprPercent) / 100 / 12;
  if (monthlyRate === 0) {
    return roundCents(principal / months);
  }

  const factor = Math.pow(1 + monthlyRate, months);
  return roundCents((principal * (monthlyRate * factor)) / (factor - 1));
}

function runSchedule(
  principalUsd: number,
  aprPercent: number,
  termMonths: number,
  extraMonthlyPrincipalUsd: number,
  lumpSumPrincipalUsd: number,
  lumpSumMonth: number,
): { schedule: AmortizationRow[]; totalInterestUsd: number; scheduledPaymentUsd: number } {
  const principal = roundCents(Math.max(0, principalUsd));
  const term = Math.max(1, Math.round(termMonths));
  const monthlyRate = Math.max(0, aprPercent) / 100 / 12;
  const scheduledPayment = calculateMonthlyPayment(principal, aprPercent, term);

  let balance = principal;
  let cumulativeInterest = 0;
  const schedule: AmortizationRow[] = [];

  for (let month = 1; month <= term && balance > 0.005; month++) {
    const beginningBalance = balance;
    const interest = roundCents(beginningBalance * monthlyRate);

    let principalFromScheduled = roundCents(scheduledPayment - interest);
    if (month === term || principalFromScheduled >= beginningBalance) {
      principalFromScheduled = beginningBalance;
    }

    const balanceAfterScheduled = roundCents(Math.max(0, beginningBalance - principalFromScheduled));
    const plannedExtra =
      Math.max(0, extraMonthlyPrincipalUsd) +
      (month === lumpSumMonth ? Math.max(0, lumpSumPrincipalUsd) : 0);
    const actualExtra = roundCents(Math.min(balanceAfterScheduled, plannedExtra));
    const endingBalance = roundCents(Math.max(0, balanceAfterScheduled - actualExtra));

    cumulativeInterest = roundCents(cumulativeInterest + interest);
    const actualScheduledPayment = roundCents(interest + principalFromScheduled);

    schedule.push({
      month,
      beginningBalanceUsd: beginningBalance,
      scheduledPaymentUsd: actualScheduledPayment,
      interestPaidUsd: interest,
      principalPaidUsd: principalFromScheduled,
      extraPrincipalUsd: actualExtra,
      endingBalanceUsd: endingBalance,
      cumulativeInterestUsd: cumulativeInterest,
    });

    balance = endingBalance;
  }

  return {
    schedule,
    totalInterestUsd: cumulativeInterest,
    scheduledPaymentUsd: scheduledPayment,
  };
}

/**
 * Generates a full month-by-month auto loan amortization schedule and calculates
 * interest & term savings from optional extra principal prepayments.
 */
export function buildAmortizationSchedule(input: AmortizationInput): AmortizationResult {
  const principal = Math.max(0, input.principalUsd);
  const apr = Math.max(0, input.aprPercent);
  const term = Math.max(1, Math.round(input.termMonths));
  const extraMonthly = Math.max(0, input.extraMonthlyPrincipalUsd ?? 0);
  const lumpSum = Math.max(0, input.lumpSumPrincipalUsd ?? 0);
  const lumpMonth = Math.max(1, Math.round(input.lumpSumMonth ?? 1));

  const baseline = runSchedule(principal, apr, term, 0, 0, 0);
  const actual =
    extraMonthly > 0 || lumpSum > 0
      ? runSchedule(principal, apr, term, extraMonthly, lumpSum, lumpMonth)
      : baseline;

  const actualPayoffMonths = actual.schedule.length;
  const monthsSaved = Math.max(0, baseline.schedule.length - actualPayoffMonths);
  const interestSavedUsd = roundCents(
    Math.max(0, baseline.totalInterestUsd - actual.totalInterestUsd),
  );
  const totalAmountPaidUsd = roundCents(principal + actual.totalInterestUsd);

  return {
    principalUsd: roundCents(principal),
    aprPercent: apr,
    scheduledTermMonths: term,
    actualPayoffMonths,
    monthsSaved,
    scheduledMonthlyPaymentUsd: actual.scheduledPaymentUsd,
    baselineTotalInterestUsd: baseline.totalInterestUsd,
    totalInterestPaidUsd: actual.totalInterestUsd,
    interestSavedUsd,
    totalAmountPaidUsd,
    schedule: actual.schedule,
  };
}

/**
 * End-to-end U.S. vehicle purchase calculator: computes state-specific OTD price,
 * net trade-in equity (including negative equity rollover), financed loan principal,
 * and full amortization schedule.
 */
export function calculateOtdAndAutoLoan(input: FullAutoLoanOtdInput): FullAutoLoanOtdResult {
  const otd = calculateOtdSalesTax({
    vehiclePriceUsd: input.vehiclePriceUsd,
    tradeInValueUsd: input.tradeInValueUsd ?? 0,
    manufacturerRebateUsd: input.manufacturerRebateUsd ?? 0,
    taxRatePercent: input.customTaxRatePercent ?? input.state.avg_combined_rate_pct,
    tradeInRule: input.state.trade_in_rule,
    tradeInCapUsd: input.state.trade_in_cap_usd,
    maxSalesTaxCapUsd: input.state.max_sales_tax_cap_usd,
    rebateTaxable: input.state.rebate_taxable,
    docFeeUsd: input.docFeeUsd ?? 0,
    titleRegFeesUsd: input.titleRegFeesUsd ?? input.state.avg_title_reg_fees_usd,
  });

  const netTradeInEquityUsd = roundCents(
    (input.tradeInValueUsd ?? 0) - Math.max(0, input.tradeInPayoffUsd ?? 0),
  );
  const downPayment = Math.max(0, input.downPaymentUsd ?? 0);
  const financedPrincipalUsd = roundCents(
    Math.max(0, otd.outTheDoorPriceUsd - downPayment - netTradeInEquityUsd),
  );

  const loan = buildAmortizationSchedule({
    principalUsd: financedPrincipalUsd,
    aprPercent: input.aprPercent,
    termMonths: input.termMonths,
    extraMonthlyPrincipalUsd: input.extraMonthlyPrincipalUsd ?? 0,
  });

  return {
    stateAbbr: input.state.abbr,
    stateName: input.state.name,
    otd,
    netTradeInEquityUsd,
    financedPrincipalUsd,
    loan,
  };
}

/** Helper to load the bundled U.S. 50-state (+ D.C.) auto tax dataset. */
export function loadUsStateAutoTaxDataset(): UsStateAutoTaxDataset {
  const currentDir = dirname(fileURLToPath(import.meta.url));
  const dataPath = resolve(currentDir, '../data/us-state-auto-tax-2026.json');
  return JSON.parse(readFileSync(dataPath, 'utf8')) as UsStateAutoTaxDataset;
}

// Runnable CLI example: `node src/amortization.ts`
const isDirectExecution =
  process.argv[1] != null && resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isDirectExecution) {
  const dataset = loadUsStateAutoTaxDataset();
  const byAbbr = new Map(dataset.states.map((s) => [s.abbr, s]));

  console.log('=== U.S. Auto Loan OTD & State Trade-In Tax Credit Comparison ===');
  console.log(
    `Loaded ${dataset.states.length} U.S. jurisdictions (${dataset.coverage.full_trade_in_credit_count} full credit, ${dataset.coverage.capped_trade_in_credit_count} capped, ${dataset.coverage.no_trade_in_credit_count} no credit).\n`,
  );
  console.log(
    'Benchmark Scenario: $45,000 vehicle, $15,000 trade-in (paid off), $5,000 down, $399 doc fee, 6.49% APR, 60 months\n',
  );

  const sampleAbbrs = ['CA', 'TX', 'MI', 'SC', 'FL', 'OR'];
  const rows = sampleAbbrs.map((abbr) => {
    const state = byAbbr.get(abbr);
    if (!state) throw new Error(`State ${abbr} not found.`);

    const res = calculateOtdAndAutoLoan({
      state,
      vehiclePriceUsd: 45_000,
      tradeInValueUsd: 15_000,
      downPaymentUsd: 5_000,
      docFeeUsd: 399,
      aprPercent: 6.49,
      termMonths: 60,
    });

    return {
      State: `${state.name} (${state.abbr})`,
      'Trade-In Rule': state.trade_in_rule,
      'Sales Tax ($)': res.otd.salesTaxDueUsd,
      'Trade-In Tax Saved ($)': res.otd.tradeInTaxSavingsUsd,
      'OTD Price ($)': res.otd.outTheDoorPriceUsd,
      'Loan Principal ($)': res.financedPrincipalUsd,
      'Monthly ($)': res.loan.scheduledMonthlyPaymentUsd,
      'Total Interest ($)': res.loan.totalInterestPaidUsd,
    };
  });

  console.table(rows);

  // Prepayment comparison on Texas scenario
  const texas = byAbbr.get('TX')!;
  const txExtra = calculateOtdAndAutoLoan({
    state: texas,
    vehiclePriceUsd: 45_000,
    tradeInValueUsd: 15_000,
    downPaymentUsd: 5_000,
    docFeeUsd: 399,
    aprPercent: 6.49,
    termMonths: 60,
    extraMonthlyPrincipalUsd: 150,
  });

  console.log(
    `\nExtra-Principal Prepayment Impact (Texas, +$150/mo extra principal on $${txExtra.financedPrincipalUsd.toFixed(2)} @ 6.49% APR):`,
  );
  console.log(
    `  Payoff shortened from ${txExtra.loan.scheduledTermMonths} to ${txExtra.loan.actualPayoffMonths} months (${txExtra.loan.monthsSaved} months saved)`,
  );
  console.log(
    `  Interest reduced from $${txExtra.loan.baselineTotalInterestUsd.toFixed(2)} to $${txExtra.loan.totalInterestPaidUsd.toFixed(2)} ($${txExtra.loan.interestSavedUsd.toFixed(2)} saved)`,
  );
}
