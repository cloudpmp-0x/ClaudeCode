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

export interface DcfResult {
  pvOfFCFs: number;
  terminalValue: number;
  pvOfTerminalValue: number;
  enterpriseValue: number;
  equityValue: number;
  pricePerShare: number;
  terminalValuePctOfEV: number;
}

/**
 * Discounted Cash Flow valuation with Gordon Growth terminal value.
 * FCFs are assumed to occur at end of each period (period 1, 2, …, n).
 */
export function dcf(
  freeCashFlows: number[],
  discountRate: number,
  terminalGrowthRate: number,
  netDebt = 0,
  sharesOutstanding = 1
): DcfResult {
  if (discountRate <= terminalGrowthRate) {
    throw new Error("Discount rate must exceed terminal growth rate");
  }
  const lastFCF = freeCashFlows[freeCashFlows.length - 1];
  const terminalValue =
    (lastFCF * (1 + terminalGrowthRate)) / (discountRate - terminalGrowthRate);

  const pvFCFs = freeCashFlows.map(
    (cf, t) => cf / Math.pow(1 + discountRate, t + 1)
  );
  const totalPvFCFs = pvFCFs.reduce((a, b) => a + b, 0);
  const pvOfTerminalValue =
    terminalValue / Math.pow(1 + discountRate, freeCashFlows.length);

  const enterpriseValue = totalPvFCFs + pvOfTerminalValue;
  const equityValue = enterpriseValue - netDebt;
  const pricePerShare = equityValue / sharesOutstanding;

  return {
    pvOfFCFs: totalPvFCFs,
    terminalValue,
    pvOfTerminalValue,
    enterpriseValue,
    equityValue,
    pricePerShare,
    terminalValuePctOfEV: pvOfTerminalValue / enterpriseValue,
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
