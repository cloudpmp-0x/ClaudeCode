#!/usr/bin/env node
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";
import {
  gordonGrowthModel,
  cagr,
  formatCurrency,
  formatPercent,
  formatMultiple,
} from "@financial-services/financial-analysis/utils.js";

const server = new McpServer({
  name: "equity-research",
  version: "1.0.0",
});

// ---------- Financial Ratio Analysis ----------
server.tool(
  "financial_ratio_analysis",
  "Compute key financial ratios (profitability, liquidity, leverage, efficiency) from financial statements",
  {
    revenue: z.number().describe("Total revenue"),
    cogs: z.number().describe("Cost of goods sold"),
    operatingIncome: z.number().describe("Operating income / EBIT"),
    netIncome: z.number().describe("Net income"),
    totalAssets: z.number().positive().describe("Total assets"),
    totalEquity: z.number().describe("Total shareholders' equity"),
    totalDebt: z.number().describe("Total debt (short + long term)"),
    currentAssets: z.number().describe("Total current assets"),
    currentLiabilities: z.number().positive().describe("Total current liabilities"),
    inventory: z.number().default(0).describe("Inventory"),
    accountsReceivable: z.number().default(0).describe("Accounts receivable"),
    ebitda: z.number().describe("EBITDA"),
    interestExpense: z.number().default(0).describe("Interest expense"),
  },
  async (params) => {
    const {
      revenue, cogs, operatingIncome, netIncome, totalAssets,
      totalEquity, totalDebt, currentAssets, currentLiabilities,
      inventory, accountsReceivable, ebitda, interestExpense,
    } = params;

    return {
      content: [
        {
          type: "text" as const,
          text: JSON.stringify({
            profitability: {
              grossMargin: formatPercent((revenue - cogs) / revenue),
              operatingMargin: formatPercent(operatingIncome / revenue),
              netMargin: formatPercent(netIncome / revenue),
              ebitdaMargin: formatPercent(ebitda / revenue),
              returnOnEquity: formatPercent(netIncome / totalEquity),
              returnOnAssets: formatPercent(netIncome / totalAssets),
            },
            liquidity: {
              currentRatio: formatMultiple(currentAssets / currentLiabilities),
              quickRatio: formatMultiple(
                (currentAssets - inventory) / currentLiabilities
              ),
            },
            leverage: {
              debtToEquity: formatMultiple(totalDebt / totalEquity),
              debtToAssets: formatPercent(totalDebt / totalAssets),
              interestCoverage:
                interestExpense > 0
                  ? formatMultiple(ebitda / interestExpense)
                  : "N/A (no interest expense)",
              netDebtToEbitda: formatMultiple(
                (totalDebt - (currentAssets * 0.1)) / ebitda
              ),
            },
            efficiency: {
              assetTurnover: formatMultiple(revenue / totalAssets),
              receivablesDays:
                accountsReceivable > 0
                  ? `${((accountsReceivable / revenue) * 365).toFixed(0)} days`
                  : "N/A",
              inventoryDays:
                inventory > 0
                  ? `${((inventory / cogs) * 365).toFixed(0)} days`
                  : "N/A",
            },
          }, null, 2),
        },
      ],
    };
  }
);

// ---------- Stock Valuation Multi-Method ----------
server.tool(
  "stock_valuation",
  "Value a stock using multiple methodologies (DDM, P/E, EV/EBITDA, PEG)",
  {
    currentPrice: z.number().positive().describe("Current stock price"),
    eps: z.number().describe("Earnings per share (TTM)"),
    dividendPerShare: z.number().default(0).describe("Annual dividend per share"),
    epsGrowthRate: z.number().describe("Expected EPS growth rate"),
    costOfEquity: z.number().describe("Required rate of return"),
    ebitdaPerShare: z.number().positive().describe("EBITDA per share"),
    peerAvgPE: z.number().positive().describe("Peer group average P/E"),
    peerAvgEvEbitda: z.number().positive().describe("Peer group average EV/EBITDA"),
    netDebtPerShare: z.number().default(0).describe("Net debt per share"),
  },
  async (params) => {
    const {
      currentPrice, eps, dividendPerShare, epsGrowthRate,
      costOfEquity, ebitdaPerShare, peerAvgPE, peerAvgEvEbitda,
      netDebtPerShare,
    } = params;

    const valuations: Record<string, string> = {};

    // P/E Based
    valuations["P/E Comp Value"] = formatCurrency(eps * peerAvgPE);

    // EV/EBITDA Based
    valuations["EV/EBITDA Comp Value"] = formatCurrency(
      ebitdaPerShare * peerAvgEvEbitda - netDebtPerShare
    );

    // PEG Ratio
    const pegRatio = eps > 0 && epsGrowthRate > 0
      ? (currentPrice / eps) / (epsGrowthRate * 100)
      : null;
    if (pegRatio !== null) {
      valuations["PEG Ratio"] = formatMultiple(pegRatio);
      valuations["PEG Verdict"] =
        pegRatio < 1 ? "UNDERVALUED" : pegRatio > 2 ? "OVERVALUED" : "FAIRLY VALUED";
    }

    // DDM (only if dividend-paying)
    if (dividendPerShare > 0 && costOfEquity > epsGrowthRate) {
      const ddmValue = gordonGrowthModel(
        dividendPerShare * (1 + epsGrowthRate),
        costOfEquity,
        epsGrowthRate
      );
      valuations["DDM Value"] = formatCurrency(ddmValue);
    }

    // Upside/downside summary
    const impliedValues = Object.entries(valuations)
      .filter(([k]) => k.includes("Value"))
      .map(([, v]) => parseFloat(v.replace(/[$,]/g, "")));
    const avgImplied =
      impliedValues.reduce((a, b) => a + b, 0) / impliedValues.length;

    return {
      content: [
        {
          type: "text" as const,
          text: JSON.stringify({
            currentPrice: formatCurrency(currentPrice),
            valuations,
            summary: {
              averageImpliedValue: formatCurrency(avgImplied),
              upsideDownside: formatPercent(avgImplied / currentPrice - 1),
              recommendation:
                avgImplied > currentPrice * 1.15
                  ? "BUY"
                  : avgImplied < currentPrice * 0.85
                    ? "SELL"
                    : "HOLD",
            },
          }, null, 2),
        },
      ],
    };
  }
);

// ---------- Earnings Growth Analysis ----------
server.tool(
  "earnings_growth_analysis",
  "Analyze historical and projected earnings growth trajectory",
  {
    historicalEps: z.array(z.number()).min(2).describe("Historical EPS values (oldest to newest)"),
    projectedEps: z.array(z.number()).min(1).describe("Projected future EPS values"),
    periodLabels: z.array(z.string()).optional().describe("Labels for each period (e.g. ['FY2021','FY2022',...])"),
  },
  async ({ historicalEps, projectedEps, periodLabels }) => {
    const historicalGrowth = historicalEps.slice(1).map((eps, i) =>
      historicalEps[i] !== 0 ? (eps - historicalEps[i]) / Math.abs(historicalEps[i]) : 0
    );
    const projectedGrowth = [
      (projectedEps[0] - historicalEps[historicalEps.length - 1]) /
        Math.abs(historicalEps[historicalEps.length - 1]),
      ...projectedEps.slice(1).map((eps, i) =>
        projectedEps[i] !== 0 ? (eps - projectedEps[i]) / Math.abs(projectedEps[i]) : 0
      ),
    ];

    const historicalCagr = cagr(
      Math.abs(historicalEps[0]),
      Math.abs(historicalEps[historicalEps.length - 1]),
      historicalEps.length - 1
    );
    const projectedCagr = cagr(
      Math.abs(historicalEps[historicalEps.length - 1]),
      Math.abs(projectedEps[projectedEps.length - 1]),
      projectedEps.length
    );

    const allEps = [...historicalEps, ...projectedEps];
    const labels = periodLabels ?? allEps.map((_, i) => `Period ${i + 1}`);

    return {
      content: [
        {
          type: "text" as const,
          text: JSON.stringify({
            epsTimeline: labels.map((label, i) => ({
              period: label,
              eps: formatCurrency(allEps[i]),
              type: i < historicalEps.length ? "historical" : "projected",
            })),
            historicalGrowthRates: historicalGrowth.map(formatPercent),
            projectedGrowthRates: projectedGrowth.map(formatPercent),
            historicalCAGR: formatPercent(historicalCagr),
            projectedCAGR: formatPercent(projectedCagr),
            accelerating: projectedCagr > historicalCagr,
          }, null, 2),
        },
      ],
    };
  }
);

// ---------- Sector Comparison ----------
server.tool(
  "sector_comparison",
  "Compare a stock's key metrics against sector averages",
  {
    stockName: z.string().describe("Stock name or ticker"),
    stockMetrics: z.object({
      peRatio: z.number(),
      pbRatio: z.number(),
      dividendYield: z.number(),
      revenueGrowth: z.number(),
      netMargin: z.number(),
      roe: z.number(),
      debtToEquity: z.number(),
    }).describe("Stock's financial metrics"),
    sectorAverages: z.object({
      peRatio: z.number(),
      pbRatio: z.number(),
      dividendYield: z.number(),
      revenueGrowth: z.number(),
      netMargin: z.number(),
      roe: z.number(),
      debtToEquity: z.number(),
    }).describe("Sector average metrics"),
  },
  async ({ stockName, stockMetrics, sectorAverages }) => {
    const compare = (
      label: string,
      stock: number,
      sector: number,
      higherIsBetter: boolean,
      formatter: (v: number) => string
    ) => {
      const diff = (stock - sector) / Math.abs(sector);
      const rating = higherIsBetter
        ? diff > 0.1 ? "ABOVE" : diff < -0.1 ? "BELOW" : "IN-LINE"
        : diff < -0.1 ? "ABOVE" : diff > 0.1 ? "BELOW" : "IN-LINE";
      return {
        metric: label,
        stock: formatter(stock),
        sector: formatter(sector),
        premium: formatPercent(diff),
        rating,
      };
    };

    const comparisons = [
      compare("P/E Ratio", stockMetrics.peRatio, sectorAverages.peRatio, false, (v) => formatMultiple(v)),
      compare("P/B Ratio", stockMetrics.pbRatio, sectorAverages.pbRatio, false, (v) => formatMultiple(v)),
      compare("Dividend Yield", stockMetrics.dividendYield, sectorAverages.dividendYield, true, formatPercent),
      compare("Revenue Growth", stockMetrics.revenueGrowth, sectorAverages.revenueGrowth, true, formatPercent),
      compare("Net Margin", stockMetrics.netMargin, sectorAverages.netMargin, true, formatPercent),
      compare("ROE", stockMetrics.roe, sectorAverages.roe, true, formatPercent),
      compare("Debt/Equity", stockMetrics.debtToEquity, sectorAverages.debtToEquity, false, (v) => formatMultiple(v)),
    ];

    const aboveCount = comparisons.filter((c) => c.rating === "ABOVE").length;

    return {
      content: [
        {
          type: "text" as const,
          text: JSON.stringify({
            stock: stockName,
            comparisons,
            overallRating:
              aboveCount >= 5
                ? "STRONG OUTPERFORMER"
                : aboveCount >= 3
                  ? "OUTPERFORMER"
                  : aboveCount >= 2
                    ? "IN-LINE"
                    : "UNDERPERFORMER",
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
