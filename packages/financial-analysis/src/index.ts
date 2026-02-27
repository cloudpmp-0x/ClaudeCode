#!/usr/bin/env node
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";
import {
  npv,
  irr,
  wacc,
  cagr,
  presentValue,
  futureValue,
  gordonGrowthModel,
  sharpeRatio,
  standardDeviation,
  dcfAnalysis,
  formatCurrency,
  formatPercent,
  formatMultiple,
} from "./utils.js";

const server = new McpServer({
  name: "financial-analysis",
  version: "1.0.0",
});

// ---------- NPV ----------
server.tool(
  "npv",
  "Calculate Net Present Value of a series of cash flows",
  {
    cashFlows: z.array(z.number()).describe("Array of cash flows (index 0 = time 0)"),
    discountRate: z.number().describe("Discount rate (e.g. 0.10 for 10%)"),
  },
  async ({ cashFlows, discountRate }) => {
    const result = npv(cashFlows, discountRate);
    return {
      content: [
        {
          type: "text" as const,
          text: JSON.stringify({
            npv: result,
            formatted: formatCurrency(result),
            discountRate: formatPercent(discountRate),
            periods: cashFlows.length - 1,
          }, null, 2),
        },
      ],
    };
  }
);

// ---------- IRR ----------
server.tool(
  "irr",
  "Calculate Internal Rate of Return for a series of cash flows",
  {
    cashFlows: z.array(z.number()).describe("Array of cash flows (index 0 is typically negative initial investment)"),
  },
  async ({ cashFlows }) => {
    const result = irr(cashFlows);
    return {
      content: [
        {
          type: "text" as const,
          text: JSON.stringify({
            irr: result,
            formatted: formatPercent(result),
          }, null, 2),
        },
      ],
    };
  }
);

// ---------- WACC ----------
server.tool(
  "wacc",
  "Calculate Weighted Average Cost of Capital",
  {
    equityWeight: z.number().describe("Weight of equity in capital structure (0-1)"),
    costOfEquity: z.number().describe("Cost of equity (e.g. 0.12 for 12%)"),
    debtWeight: z.number().describe("Weight of debt in capital structure (0-1)"),
    costOfDebt: z.number().describe("Cost of debt (e.g. 0.05 for 5%)"),
    taxRate: z.number().describe("Corporate tax rate (e.g. 0.21 for 21%)"),
  },
  async (params) => {
    const result = wacc(
      params.equityWeight,
      params.costOfEquity,
      params.debtWeight,
      params.costOfDebt,
      params.taxRate
    );
    return {
      content: [
        {
          type: "text" as const,
          text: JSON.stringify({
            wacc: result,
            formatted: formatPercent(result),
            components: {
              equityCost: formatPercent(params.equityWeight * params.costOfEquity),
              afterTaxDebtCost: formatPercent(
                params.debtWeight * params.costOfDebt * (1 - params.taxRate)
              ),
            },
          }, null, 2),
        },
      ],
    };
  }
);

// ---------- CAGR ----------
server.tool(
  "cagr",
  "Calculate Compound Annual Growth Rate",
  {
    beginningValue: z.number().positive().describe("Starting value"),
    endingValue: z.number().positive().describe("Ending value"),
    years: z.number().positive().describe("Number of years"),
  },
  async ({ beginningValue, endingValue, years }) => {
    const result = cagr(beginningValue, endingValue, years);
    return {
      content: [
        {
          type: "text" as const,
          text: JSON.stringify({
            cagr: result,
            formatted: formatPercent(result),
            beginningValue: formatCurrency(beginningValue),
            endingValue: formatCurrency(endingValue),
            years,
          }, null, 2),
        },
      ],
    };
  }
);

// ---------- Present Value ----------
server.tool(
  "present_value",
  "Calculate Present Value of a future cash flow",
  {
    futureValue: z.number().describe("Future cash flow amount"),
    rate: z.number().describe("Discount rate per period"),
    periods: z.number().int().positive().describe("Number of periods"),
  },
  async (params) => {
    const result = presentValue(params.futureValue, params.rate, params.periods);
    return {
      content: [
        {
          type: "text" as const,
          text: JSON.stringify({
            presentValue: result,
            formatted: formatCurrency(result),
          }, null, 2),
        },
      ],
    };
  }
);

// ---------- Future Value ----------
server.tool(
  "future_value",
  "Calculate Future Value of a present cash flow",
  {
    presentValue: z.number().describe("Present cash flow amount"),
    rate: z.number().describe("Growth rate per period"),
    periods: z.number().int().positive().describe("Number of periods"),
  },
  async (params) => {
    const result = futureValue(params.presentValue, params.rate, params.periods);
    return {
      content: [
        {
          type: "text" as const,
          text: JSON.stringify({
            futureValue: result,
            formatted: formatCurrency(result),
          }, null, 2),
        },
      ],
    };
  }
);

// ---------- Gordon Growth Model ----------
server.tool(
  "gordon_growth_model",
  "Calculate intrinsic stock value using the Dividend Discount Model (Gordon Growth)",
  {
    annualDividend: z.number().positive().describe("Expected annual dividend per share"),
    costOfEquity: z.number().describe("Required rate of return / cost of equity"),
    growthRate: z.number().describe("Perpetual dividend growth rate"),
  },
  async ({ annualDividend, costOfEquity, growthRate }) => {
    const result = gordonGrowthModel(annualDividend, costOfEquity, growthRate);
    return {
      content: [
        {
          type: "text" as const,
          text: JSON.stringify({
            intrinsicValue: result,
            formatted: formatCurrency(result),
            dividendYield: formatPercent(annualDividend / result),
          }, null, 2),
        },
      ],
    };
  }
);

// ---------- Sharpe Ratio ----------
server.tool(
  "sharpe_ratio",
  "Calculate risk-adjusted return (Sharpe Ratio) given historical returns",
  {
    returns: z.array(z.number()).describe("Array of periodic returns (e.g. monthly)"),
    riskFreeRate: z.number().describe("Risk-free rate for the same period"),
  },
  async ({ returns, riskFreeRate }) => {
    const result = sharpeRatio(returns, riskFreeRate);
    const sd = standardDeviation(returns);
    const meanReturn = returns.reduce((a, b) => a + b, 0) / returns.length;
    return {
      content: [
        {
          type: "text" as const,
          text: JSON.stringify({
            sharpeRatio: result,
            formatted: formatMultiple(result),
            meanReturn: formatPercent(meanReturn),
            volatility: formatPercent(sd),
            riskFreeRate: formatPercent(riskFreeRate),
          }, null, 2),
        },
      ],
    };
  }
);

// ---------- DCF Analysis ----------
server.tool(
  "dcf_analysis",
  "Comprehensive Discounted Cash Flow analysis: projects revenue to FCF, computes terminal value (perpetuity growth and exit multiple), enterprise/equity value, price per share, and WACC vs terminal-growth sensitivity matrix",
  {
    baseRevenue: z.number().positive().describe("Most recent annual revenue (LTM)"),
    revenueGrowthRates: z.array(z.number()).describe("Projected revenue growth rate for each forecast year (e.g. [0.15, 0.12, 0.10, 0.08, 0.06])"),
    ebitdaMargin: z.number().min(0).max(1).describe("Target EBITDA margin as a decimal (e.g. 0.25 for 25%)"),
    taxRate: z.number().min(0).max(1).default(0.21).describe("Effective tax rate (default 21%)"),
    capexPctOfRevenue: z.number().min(0).max(1).default(0.05).describe("Capital expenditure as % of revenue (default 5%)"),
    nwcPctOfRevenue: z.number().min(0).max(1).default(0.08).describe("Net working capital as % of revenue (default 8%)"),
    daRate: z.number().min(0).max(1).default(0.03).describe("Depreciation & amortization as % of revenue (default 3%)"),
    discountRate: z.number().describe("WACC or discount rate (e.g. 0.10 for 10%)"),
    terminalGrowthRate: z.number().describe("Long-term perpetual growth rate (e.g. 0.025 for 2.5%)"),
    exitEbitdaMultiple: z.number().positive().default(12).describe("Exit EV/EBITDA multiple for terminal value (default 12x)"),
    netDebt: z.number().default(0).describe("Net debt (total debt minus cash) to bridge EV to equity value"),
    sharesOutstanding: z.number().positive().default(1).describe("Diluted shares outstanding for per-share valuation"),
  },
  async (params) => {
    const result = dcfAnalysis(params);

    const formatProjection = (p: (typeof result.projections)[0]) => ({
      year: p.year,
      revenue: formatCurrency(p.revenue),
      ebitda: formatCurrency(p.ebitda),
      ebit: formatCurrency(p.ebit),
      nopat: formatCurrency(p.nopat),
      capex: formatCurrency(p.capex),
      changeInNWC: formatCurrency(p.changeInNWC),
      fcf: formatCurrency(p.fcf),
    });

    const formatValuation = (v: typeof result.valuation.perpetuityGrowth) => ({
      enterpriseValue: formatCurrency(v.enterpriseValue),
      equityValue: formatCurrency(v.equityValue),
      pricePerShare: formatCurrency(v.pricePerShare),
      terminalValuePctOfEV: formatPercent(v.terminalValuePctOfEV),
    });

    const sensitivityTable = result.sensitivity
      .filter((s) => !isNaN(s.ev))
      .map((s) => ({
        wacc: formatPercent(s.wacc),
        terminalGrowthRate: formatPercent(s.tgr),
        enterpriseValue: formatCurrency(s.ev),
        pricePerShare: formatCurrency(
          (s.ev - params.netDebt) / params.sharesOutstanding
        ),
      }));

    return {
      content: [
        {
          type: "text" as const,
          text: JSON.stringify(
            {
              projections: result.projections.map(formatProjection),
              pvOfProjectedFCFs: formatCurrency(result.totalPVofFCFs),
              terminalValue: {
                perpetuityGrowthMethod: {
                  terminalValue: formatCurrency(result.terminalValues.perpetuityGrowth.terminalValue),
                  pvOfTerminalValue: formatCurrency(result.terminalValues.perpetuityGrowth.pvTerminal),
                },
                exitMultipleMethod: {
                  terminalValue: formatCurrency(result.terminalValues.exitMultiple.terminalValue),
                  pvOfTerminalValue: formatCurrency(result.terminalValues.exitMultiple.pvTerminal),
                },
              },
              valuation: {
                perpetuityGrowthMethod: formatValuation(result.valuation.perpetuityGrowth),
                exitMultipleMethod: formatValuation(result.valuation.exitMultiple),
              },
              sensitivityAnalysis: sensitivityTable,
              assumptions: {
                baseRevenue: formatCurrency(result.assumptions.baseRevenue),
                revenueGrowthRates: result.assumptions.revenueGrowthRates.map(formatPercent),
                ebitdaMargin: formatPercent(result.assumptions.ebitdaMargin),
                taxRate: formatPercent(result.assumptions.taxRate),
                capexPctOfRevenue: formatPercent(result.assumptions.capexPctOfRevenue),
                nwcPctOfRevenue: formatPercent(result.assumptions.nwcPctOfRevenue),
                daRate: formatPercent(result.assumptions.daRate),
                discountRate: formatPercent(result.assumptions.discountRate),
                terminalGrowthRate: formatPercent(result.assumptions.terminalGrowthRate),
                exitEbitdaMultiple: formatMultiple(result.assumptions.exitEbitdaMultiple),
                netDebt: formatCurrency(result.assumptions.netDebt),
                sharesOutstanding: result.assumptions.sharesOutstanding.toLocaleString(),
              },
            },
            null,
            2
          ),
        },
      ],
    };
  }
);

// ---------- Start server ----------
async function main() {
  const transport = new StdioServerTransport();
  await server.connect(transport);
}

main().catch(console.error);
