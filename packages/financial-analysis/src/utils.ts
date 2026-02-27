/**
 * Shared financial calculation utilities used across all financial service plugins.
 */

export function formatCurrency(value: number, currency = "USD"): string {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency,
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(value);
}

export function formatPercent(value: number, decimals = 2): string {
  return `${(value * 100).toFixed(decimals)}%`;
}

export function formatMultiple(value: number, decimals = 1): string {
  return `${value.toFixed(decimals)}x`;
}

/** Present Value of a single future cash flow */
export function presentValue(
  futureValue: number,
  rate: number,
  periods: number
): number {
  return futureValue / Math.pow(1 + rate, periods);
}

/** Future Value of a single present cash flow */
export function futureValue(
  presentVal: number,
  rate: number,
  periods: number
): number {
  return presentVal * Math.pow(1 + rate, periods);
}

/** Net Present Value of a series of cash flows */
export function npv(cashFlows: number[], discountRate: number): number {
  return cashFlows.reduce(
    (sum, cf, t) => sum + cf / Math.pow(1 + discountRate, t),
    0
  );
}

/** Internal Rate of Return via Newton-Raphson */
export function irr(cashFlows: number[], guess = 0.1): number {
  let rate = guess;
  for (let i = 0; i < 1000; i++) {
    const fVal = cashFlows.reduce(
      (s, cf, t) => s + cf / Math.pow(1 + rate, t),
      0
    );
    const fPrime = cashFlows.reduce(
      (s, cf, t) => s - (t * cf) / Math.pow(1 + rate, t + 1),
      0
    );
    if (Math.abs(fPrime) < 1e-12) break;
    const newRate = rate - fVal / fPrime;
    if (Math.abs(newRate - rate) < 1e-10) return newRate;
    rate = newRate;
  }
  return rate;
}

/** Weighted Average Cost of Capital */
export function wacc(
  equityWeight: number,
  costOfEquity: number,
  debtWeight: number,
  costOfDebt: number,
  taxRate: number
): number {
  return (
    equityWeight * costOfEquity + debtWeight * costOfDebt * (1 - taxRate)
  );
}

/** Compound Annual Growth Rate */
export function cagr(
  beginningValue: number,
  endingValue: number,
  years: number
): number {
  return Math.pow(endingValue / beginningValue, 1 / years) - 1;
}

/** Standard deviation of an array of numbers */
export function standardDeviation(values: number[]): number {
  const n = values.length;
  if (n < 2) return 0;
  const mean = values.reduce((a, b) => a + b, 0) / n;
  const variance =
    values.reduce((sum, v) => sum + Math.pow(v - mean, 2), 0) / (n - 1);
  return Math.sqrt(variance);
}

/** Sharpe ratio */
export function sharpeRatio(
  returns: number[],
  riskFreeRate: number
): number {
  const meanReturn = returns.reduce((a, b) => a + b, 0) / returns.length;
  const sd = standardDeviation(returns);
  if (sd === 0) return 0;
  return (meanReturn - riskFreeRate) / sd;
}

/** Project Free Cash Flows from base revenue */
export function projectFCFs(
  baseRevenue: number,
  revenueGrowthRates: number[],
  ebitdaMargin: number,
  taxRate: number,
  capexPctOfRevenue: number,
  nwcPctOfRevenue: number,
  daRate: number
): { years: DCFYearProjection[]; fcfs: number[] } {
  const years: DCFYearProjection[] = [];
  const fcfs: number[] = [];
  let prevRevenue = baseRevenue;
  let prevNWC = baseRevenue * nwcPctOfRevenue;

  for (let i = 0; i < revenueGrowthRates.length; i++) {
    const revenue = prevRevenue * (1 + revenueGrowthRates[i]);
    const ebitda = revenue * ebitdaMargin;
    const depreciation = revenue * daRate;
    const ebit = ebitda - depreciation;
    const taxes = ebit * taxRate;
    const nopat = ebit - taxes;
    const capex = revenue * capexPctOfRevenue;
    const nwc = revenue * nwcPctOfRevenue;
    const changeInNWC = nwc - prevNWC;
    const fcf = nopat + depreciation - capex - changeInNWC;

    years.push({
      year: i + 1,
      revenue,
      ebitda,
      ebit,
      nopat,
      depreciation,
      capex,
      changeInNWC,
      fcf,
    });
    fcfs.push(fcf);

    prevRevenue = revenue;
    prevNWC = nwc;
  }

  return { years, fcfs };
}

export interface DCFYearProjection {
  year: number;
  revenue: number;
  ebitda: number;
  ebit: number;
  nopat: number;
  depreciation: number;
  capex: number;
  changeInNWC: number;
  fcf: number;
}

export interface TerminalValueResult {
  perpetuityGrowth: { terminalValue: number; pvTerminal: number };
  exitMultiple: { terminalValue: number; pvTerminal: number };
}

/** Calculate terminal value using both perpetuity growth and exit multiple methods */
export function terminalValue(
  lastFCF: number,
  lastEbitda: number,
  terminalGrowthRate: number,
  discountRate: number,
  exitEbitdaMultiple: number,
  projectionYears: number
): TerminalValueResult {
  // Gordon Growth perpetuity method
  const tvPerpGrowth =
    (lastFCF * (1 + terminalGrowthRate)) / (discountRate - terminalGrowthRate);
  const pvPerpGrowth = tvPerpGrowth / Math.pow(1 + discountRate, projectionYears);

  // Exit multiple method
  const tvExitMult = lastEbitda * exitEbitdaMultiple;
  const pvExitMult = tvExitMult / Math.pow(1 + discountRate, projectionYears);

  return {
    perpetuityGrowth: { terminalValue: tvPerpGrowth, pvTerminal: pvPerpGrowth },
    exitMultiple: { terminalValue: tvExitMult, pvTerminal: pvExitMult },
  };
}

/** Build a sensitivity matrix of enterprise values across WACC and terminal growth rate ranges */
export function dcfSensitivity(
  fcfs: number[],
  lastFCF: number,
  waccRange: number[],
  terminalGrowthRange: number[]
): { wacc: number; tgr: number; ev: number }[] {
  const results: { wacc: number; tgr: number; ev: number }[] = [];

  for (const w of waccRange) {
    for (const tgr of terminalGrowthRange) {
      if (w <= tgr) {
        results.push({ wacc: w, tgr, ev: NaN });
        continue;
      }
      const pvFCFs = fcfs.reduce(
        (sum, cf, t) => sum + cf / Math.pow(1 + w, t + 1),
        0
      );
      const tv = (lastFCF * (1 + tgr)) / (w - tgr);
      const pvTV = tv / Math.pow(1 + w, fcfs.length);
      results.push({ wacc: w, tgr, ev: pvFCFs + pvTV });
    }
  }

  return results;
}

/** Full DCF analysis combining projections, terminal value, and valuation */
export function dcfAnalysis(params: {
  baseRevenue: number;
  revenueGrowthRates: number[];
  ebitdaMargin: number;
  taxRate: number;
  capexPctOfRevenue: number;
  nwcPctOfRevenue: number;
  daRate: number;
  discountRate: number;
  terminalGrowthRate: number;
  exitEbitdaMultiple: number;
  netDebt: number;
  sharesOutstanding: number;
}) {
  const {
    baseRevenue, revenueGrowthRates, ebitdaMargin, taxRate,
    capexPctOfRevenue, nwcPctOfRevenue, daRate, discountRate,
    terminalGrowthRate, exitEbitdaMultiple, netDebt, sharesOutstanding,
  } = params;

  // Project FCFs
  const { years, fcfs } = projectFCFs(
    baseRevenue, revenueGrowthRates, ebitdaMargin,
    taxRate, capexPctOfRevenue, nwcPctOfRevenue, daRate
  );

  // Discount projected FCFs
  const pvFCFs = fcfs.map((cf, t) => cf / Math.pow(1 + discountRate, t + 1));
  const totalPVofFCFs = pvFCFs.reduce((a, b) => a + b, 0);

  // Terminal value (both methods)
  const lastFCF = fcfs[fcfs.length - 1];
  const lastEbitda = years[years.length - 1].ebitda;
  const tv = terminalValue(
    lastFCF, lastEbitda, terminalGrowthRate,
    discountRate, exitEbitdaMultiple, fcfs.length
  );

  // Enterprise and equity values under both methods
  const evPerpGrowth = totalPVofFCFs + tv.perpetuityGrowth.pvTerminal;
  const evExitMult = totalPVofFCFs + tv.exitMultiple.pvTerminal;

  const equityPerpGrowth = evPerpGrowth - netDebt;
  const equityExitMult = evExitMult - netDebt;

  const pricePerSharePerpGrowth = equityPerpGrowth / sharesOutstanding;
  const pricePerShareExitMult = equityExitMult / sharesOutstanding;

  // Sensitivity analysis
  const waccStep = 0.005;
  const tgrStep = 0.005;
  const waccRange = [
    discountRate - 2 * waccStep,
    discountRate - waccStep,
    discountRate,
    discountRate + waccStep,
    discountRate + 2 * waccStep,
  ];
  const tgrRange = [
    terminalGrowthRate - 2 * tgrStep,
    terminalGrowthRate - tgrStep,
    terminalGrowthRate,
    terminalGrowthRate + tgrStep,
    terminalGrowthRate + 2 * tgrStep,
  ];
  const sensitivity = dcfSensitivity(fcfs, lastFCF, waccRange, tgrRange);

  return {
    projections: years,
    fcfs,
    pvFCFs,
    totalPVofFCFs,
    terminalValues: tv,
    valuation: {
      perpetuityGrowth: {
        enterpriseValue: evPerpGrowth,
        equityValue: equityPerpGrowth,
        pricePerShare: pricePerSharePerpGrowth,
        terminalValuePctOfEV: tv.perpetuityGrowth.pvTerminal / evPerpGrowth,
      },
      exitMultiple: {
        enterpriseValue: evExitMult,
        equityValue: equityExitMult,
        pricePerShare: pricePerShareExitMult,
        terminalValuePctOfEV: tv.exitMultiple.pvTerminal / evExitMult,
      },
    },
    sensitivity,
    assumptions: {
      baseRevenue,
      revenueGrowthRates,
      ebitdaMargin,
      taxRate,
      capexPctOfRevenue,
      nwcPctOfRevenue,
      daRate,
      discountRate,
      terminalGrowthRate,
      exitEbitdaMultiple,
      netDebt,
      sharesOutstanding,
    },
  };
}

/** Gordon Growth Model — intrinsic value of a stock */
export function gordonGrowthModel(
  dividend: number,
  costOfEquity: number,
  growthRate: number
): number {
  if (costOfEquity <= growthRate) {
    throw new Error("Cost of equity must exceed growth rate");
  }
  return dividend / (costOfEquity - growthRate);
}
