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

// ---------- Start server ----------
async function main() {
  const transport = new StdioServerTransport();
  await server.connect(transport);
}

main().catch(console.error);
