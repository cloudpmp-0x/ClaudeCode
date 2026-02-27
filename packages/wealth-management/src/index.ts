#!/usr/bin/env node
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";
import {
  futureValue,
  presentValue,
  standardDeviation,
  sharpeRatio,
  formatCurrency,
  formatPercent,
  formatMultiple,
} from "@financial-services/financial-analysis/utils.js";

const server = new McpServer({
  name: "wealth-management",
  version: "1.0.0",
});

// ---------- Portfolio Optimizer ----------
server.tool(
  "portfolio_optimization",
  "Suggest an asset allocation based on risk tolerance, time horizon, and goals",
  {
    riskTolerance: z.enum(["conservative", "moderate", "aggressive"]).describe("Client risk tolerance"),
    timeHorizon: z.number().int().positive().describe("Investment time horizon in years"),
    currentAge: z.number().int().positive().describe("Client's current age"),
    portfolioValue: z.number().positive().describe("Current portfolio value"),
    annualContribution: z.number().default(0).describe("Annual contribution amount"),
    goalAmount: z.number().optional().describe("Target portfolio value"),
  },
  async ({ riskTolerance, timeHorizon, currentAge, portfolioValue, annualContribution, goalAmount }) => {
    const allocations: Record<string, Record<string, number>> = {
      conservative: {
        "US Equities": 0.25,
        "International Equities": 0.10,
        "Fixed Income": 0.40,
        "Real Estate (REITs)": 0.05,
        "Cash & Equivalents": 0.15,
        "Alternatives": 0.05,
      },
      moderate: {
        "US Equities": 0.40,
        "International Equities": 0.15,
        "Fixed Income": 0.25,
        "Real Estate (REITs)": 0.08,
        "Cash & Equivalents": 0.07,
        "Alternatives": 0.05,
      },
      aggressive: {
        "US Equities": 0.50,
        "International Equities": 0.20,
        "Fixed Income": 0.10,
        "Real Estate (REITs)": 0.08,
        "Cash & Equivalents": 0.02,
        "Alternatives": 0.10,
      },
    };

    // Adjust for age — glide path
    const retirementAge = 65;
    const yearsToRetirement = Math.max(0, retirementAge - currentAge);
    let allocation = { ...allocations[riskTolerance] };
    if (yearsToRetirement < 10) {
      const shift = (10 - yearsToRetirement) * 0.02;
      allocation["Fixed Income"] = Math.min(0.70, allocation["Fixed Income"] + shift);
      allocation["US Equities"] = Math.max(0.10, allocation["US Equities"] - shift * 0.6);
      allocation["International Equities"] = Math.max(0.05, allocation["International Equities"] - shift * 0.4);
    }

    // Projected returns by asset class
    const expectedReturns: Record<string, number> = {
      "US Equities": 0.09,
      "International Equities": 0.08,
      "Fixed Income": 0.04,
      "Real Estate (REITs)": 0.07,
      "Cash & Equivalents": 0.03,
      "Alternatives": 0.08,
    };

    const blendedReturn = Object.entries(allocation).reduce(
      (sum, [asset, weight]) => sum + weight * (expectedReturns[asset] ?? 0.05),
      0
    );

    // Project portfolio growth
    let projected = portfolioValue;
    for (let y = 0; y < timeHorizon; y++) {
      projected = projected * (1 + blendedReturn) + annualContribution;
    }

    return {
      content: [
        {
          type: "text" as const,
          text: JSON.stringify({
            clientProfile: {
              age: currentAge,
              riskTolerance,
              timeHorizon: `${timeHorizon} years`,
              yearsToRetirement,
            },
            recommendedAllocation: Object.fromEntries(
              Object.entries(allocation).map(([k, v]) => [k, formatPercent(v)])
            ),
            projections: {
              currentValue: formatCurrency(portfolioValue),
              expectedAnnualReturn: formatPercent(blendedReturn),
              projectedValue: formatCurrency(projected),
              annualContribution: formatCurrency(annualContribution),
              ...(goalAmount && {
                goalAmount: formatCurrency(goalAmount),
                onTrack: projected >= goalAmount ? "YES" : "NO",
                shortfall: projected < goalAmount ? formatCurrency(goalAmount - projected) : "$0.00",
              }),
            },
          }, null, 2),
        },
      ],
    };
  }
);

// ---------- Risk Analysis ----------
server.tool(
  "portfolio_risk_analysis",
  "Analyze portfolio risk metrics: VaR, Sharpe, drawdown, volatility",
  {
    monthlyReturns: z.array(z.number()).min(12).describe("Array of monthly portfolio returns (e.g. 0.02 for 2%)"),
    riskFreeRate: z.number().default(0.004).describe("Monthly risk-free rate"),
    portfolioValue: z.number().positive().describe("Current portfolio value"),
    confidenceLevel: z.number().default(0.95).describe("VaR confidence level (e.g. 0.95)"),
  },
  async ({ monthlyReturns, riskFreeRate, portfolioValue, confidenceLevel }) => {
    const vol = standardDeviation(monthlyReturns);
    const annualizedVol = vol * Math.sqrt(12);
    const meanReturn = monthlyReturns.reduce((a, b) => a + b, 0) / monthlyReturns.length;
    const annualizedReturn = Math.pow(1 + meanReturn, 12) - 1;
    const sr = sharpeRatio(monthlyReturns, riskFreeRate);

    // Parametric VaR (normal approximation)
    const zScores: Record<number, number> = { 0.90: 1.282, 0.95: 1.645, 0.99: 2.326 };
    const zScore = zScores[confidenceLevel] ?? 1.645;
    const monthlyVaR = portfolioValue * (meanReturn - zScore * vol);
    const annualVaR = portfolioValue * (annualizedReturn - zScore * annualizedVol);

    // Max drawdown
    let peak = -Infinity;
    let maxDrawdown = 0;
    let cumulative = 1;
    for (const r of monthlyReturns) {
      cumulative *= 1 + r;
      if (cumulative > peak) peak = cumulative;
      const drawdown = (peak - cumulative) / peak;
      if (drawdown > maxDrawdown) maxDrawdown = drawdown;
    }

    // Sortino ratio (downside deviation)
    const downsideReturns = monthlyReturns.filter((r) => r < riskFreeRate);
    const downsideDev =
      downsideReturns.length > 0
        ? Math.sqrt(
            downsideReturns.reduce((s, r) => s + Math.pow(r - riskFreeRate, 2), 0) /
              downsideReturns.length
          )
        : 0;
    const sortinoRatio = downsideDev > 0 ? (meanReturn - riskFreeRate) / downsideDev : 0;

    return {
      content: [
        {
          type: "text" as const,
          text: JSON.stringify({
            returnMetrics: {
              monthlyMeanReturn: formatPercent(meanReturn),
              annualizedReturn: formatPercent(annualizedReturn),
              cumulativeReturn: formatPercent(cumulative - 1),
            },
            riskMetrics: {
              monthlyVolatility: formatPercent(vol),
              annualizedVolatility: formatPercent(annualizedVol),
              maxDrawdown: formatPercent(maxDrawdown),
              sharpeRatio: formatMultiple(sr),
              sortinoRatio: formatMultiple(sortinoRatio),
            },
            valueAtRisk: {
              confidence: formatPercent(confidenceLevel),
              monthlyVaR: formatCurrency(Math.abs(monthlyVaR)),
              annualVaR: formatCurrency(Math.abs(annualVaR)),
              interpretation: `With ${formatPercent(confidenceLevel)} confidence, monthly loss will not exceed ${formatCurrency(Math.abs(monthlyVaR))}`,
            },
          }, null, 2),
        },
      ],
    };
  }
);

// ---------- Retirement Planner ----------
server.tool(
  "retirement_planner",
  "Project retirement readiness with savings, Social Security, and withdrawal strategy",
  {
    currentAge: z.number().int().positive(),
    retirementAge: z.number().int().positive().default(65),
    lifeExpectancy: z.number().int().positive().default(90),
    currentSavings: z.number().describe("Current retirement savings"),
    annualSavings: z.number().describe("Annual retirement contributions"),
    expectedReturn: z.number().describe("Expected annual investment return (pre-retirement)"),
    retirementReturn: z.number().default(0.05).describe("Expected annual return during retirement"),
    annualExpenses: z.number().positive().describe("Desired annual retirement spending (today's dollars)"),
    inflationRate: z.number().default(0.025).describe("Expected annual inflation rate"),
    socialSecurityAnnual: z.number().default(0).describe("Expected annual Social Security benefit"),
    socialSecurityStartAge: z.number().int().default(67).describe("Social Security claiming age"),
  },
  async (params) => {
    const {
      currentAge, retirementAge, lifeExpectancy, currentSavings,
      annualSavings, expectedReturn, retirementReturn,
      annualExpenses, inflationRate, socialSecurityAnnual,
      socialSecurityStartAge,
    } = params;

    const yearsToRetirement = retirementAge - currentAge;
    const retirementYears = lifeExpectancy - retirementAge;

    // Accumulation phase
    let balance = currentSavings;
    for (let y = 0; y < yearsToRetirement; y++) {
      balance = balance * (1 + expectedReturn) + annualSavings;
    }
    const retirementBalance = balance;

    // Decumulation phase
    const yearlyPlan: Array<{
      age: number;
      startBalance: string;
      expenses: string;
      ssIncome: string;
      withdrawal: string;
      endBalance: string;
    }> = [];
    let depleted = false;
    let depletionAge: number | null = null;

    for (let y = 0; y < retirementYears; y++) {
      const age = retirementAge + y;
      const inflatedExpenses = annualExpenses * Math.pow(1 + inflationRate, yearsToRetirement + y);
      const ss = age >= socialSecurityStartAge ? socialSecurityAnnual : 0;
      const withdrawal = Math.max(0, inflatedExpenses - ss);
      const startBal = balance;
      balance = balance * (1 + retirementReturn) - withdrawal;

      if (balance < 0 && !depleted) {
        depleted = true;
        depletionAge = age;
        balance = 0;
      }

      if (y < 5 || y >= retirementYears - 3 || y === Math.floor(retirementYears / 2)) {
        yearlyPlan.push({
          age,
          startBalance: formatCurrency(startBal),
          expenses: formatCurrency(inflatedExpenses),
          ssIncome: formatCurrency(ss),
          withdrawal: formatCurrency(withdrawal),
          endBalance: formatCurrency(Math.max(0, balance)),
        });
      }
    }

    const safeWithdrawalRate = retirementBalance > 0
      ? (annualExpenses * Math.pow(1 + inflationRate, yearsToRetirement)) / retirementBalance
      : 0;

    return {
      content: [
        {
          type: "text" as const,
          text: JSON.stringify({
            profile: {
              currentAge,
              retirementAge,
              lifeExpectancy,
              yearsToRetirement,
              retirementYears,
            },
            accumulation: {
              currentSavings: formatCurrency(currentSavings),
              annualContribution: formatCurrency(annualSavings),
              expectedReturn: formatPercent(expectedReturn),
              projectedRetirementBalance: formatCurrency(retirementBalance),
            },
            retirement: {
              annualExpensesToday: formatCurrency(annualExpenses),
              inflationAdjustedFirstYear: formatCurrency(
                annualExpenses * Math.pow(1 + inflationRate, yearsToRetirement)
              ),
              socialSecurityAnnual: formatCurrency(socialSecurityAnnual),
              impliedWithdrawalRate: formatPercent(safeWithdrawalRate),
              withdrawalRateAssessment:
                safeWithdrawalRate <= 0.04
                  ? "SAFE (at or below 4% rule)"
                  : safeWithdrawalRate <= 0.05
                    ? "MODERATE RISK"
                    : "HIGH RISK — consider reducing expenses",
            },
            outlook: {
              fundsDepleted: depleted,
              ...(depletionAge && { depletionAge }),
              finalBalance: formatCurrency(Math.max(0, balance)),
              verdict: depleted
                ? `WARNING: Funds depleted at age ${depletionAge}`
                : `On track — estimated ${formatCurrency(balance)} remaining at age ${lifeExpectancy}`,
            },
            sampleYears: yearlyPlan,
          }, null, 2),
        },
      ],
    };
  }
);

// ---------- Tax-Loss Harvesting Analyzer ----------
server.tool(
  "tax_loss_harvesting",
  "Identify tax-loss harvesting opportunities in a portfolio",
  {
    holdings: z.array(
      z.object({
        ticker: z.string(),
        shares: z.number().positive(),
        costBasis: z.number().describe("Total cost basis"),
        currentValue: z.number().describe("Current market value"),
        holdingPeriodDays: z.number().int().describe("Days held"),
      })
    ).describe("Array of portfolio holdings"),
    taxRate: z.number().default(0.37).describe("Ordinary income tax rate"),
    ltcgRate: z.number().default(0.20).describe("Long-term capital gains rate"),
  },
  async ({ holdings, taxRate, ltcgRate }) => {
    const analyzed = holdings.map((h) => {
      const gainLoss = h.currentValue - h.costBasis;
      const pctChange = gainLoss / h.costBasis;
      const isLongTerm = h.holdingPeriodDays >= 365;
      const applicableRate = isLongTerm ? ltcgRate : taxRate;
      const taxImpact = gainLoss < 0 ? Math.abs(gainLoss) * applicableRate : 0;

      return {
        ticker: h.ticker,
        costBasis: formatCurrency(h.costBasis),
        currentValue: formatCurrency(h.currentValue),
        unrealizedGainLoss: formatCurrency(gainLoss),
        percentChange: formatPercent(pctChange),
        holdingPeriod: isLongTerm ? "Long-term" : "Short-term",
        harvestCandidate: gainLoss < 0,
        potentialTaxSavings: formatCurrency(taxImpact),
      };
    });

    const harvestCandidates = analyzed.filter((a) => a.harvestCandidate);
    const totalTaxSavings = harvestCandidates.reduce(
      (sum, c) => sum + parseFloat(c.potentialTaxSavings.replace(/[$,]/g, "")),
      0
    );
    const totalLosses = harvestCandidates.reduce(
      (sum, c) => sum + parseFloat(c.unrealizedGainLoss.replace(/[$,()-]/g, "")),
      0
    );

    return {
      content: [
        {
          type: "text" as const,
          text: JSON.stringify({
            allHoldings: analyzed,
            harvestingSummary: {
              candidateCount: harvestCandidates.length,
              totalHarvestablelosses: formatCurrency(totalLosses),
              estimatedTaxSavings: formatCurrency(totalTaxSavings),
              candidates: harvestCandidates.map((c) => c.ticker),
            },
            reminder:
              "Wash-sale rule: avoid repurchasing substantially identical securities within 30 days",
          }, null, 2),
        },
      ],
    };
  }
);

async function main() {
  const transport = new StdioServerTransport();
  await server.connect(transport);
}

main().catch(console.error);
