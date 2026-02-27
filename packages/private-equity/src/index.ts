#!/usr/bin/env node
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";
import {
  irr,
  npv,
  formatCurrency,
  formatPercent,
  formatMultiple,
} from "@financial-services/financial-analysis/utils.js";

const server = new McpServer({
  name: "private-equity",
  version: "1.0.0",
});

// ---------- Fund Performance Analysis ----------
server.tool(
  "fund_performance",
  "Analyze PE fund performance metrics (IRR, TVPI, DPI, RVPI)",
  {
    capitalCalled: z.number().positive().describe("Total capital called from LPs"),
    distributions: z.number().describe("Total distributions returned to LPs"),
    navRemaining: z.number().describe("Net Asset Value of unrealized investments"),
    fundSize: z.number().positive().describe("Total committed capital"),
    vintageYear: z.number().int().describe("Fund vintage year"),
    cashFlows: z.array(z.number()).optional().describe("Annual net cash flows for IRR calculation (index 0 = initial call)"),
  },
  async ({ capitalCalled, distributions, navRemaining, fundSize, vintageYear, cashFlows }) => {
    const tvpi = (distributions + navRemaining) / capitalCalled;
    const dpi = distributions / capitalCalled;
    const rvpi = navRemaining / capitalCalled;
    const paidInPct = capitalCalled / fundSize;

    let fundIrr: string | null = null;
    if (cashFlows && cashFlows.length >= 2) {
      fundIrr = formatPercent(irr(cashFlows));
    }

    return {
      content: [
        {
          type: "text" as const,
          text: JSON.stringify({
            fundMetrics: {
              vintageYear,
              fundSize: formatCurrency(fundSize),
              capitalCalled: formatCurrency(capitalCalled),
              paidInPercent: formatPercent(paidInPct),
              distributions: formatCurrency(distributions),
              navRemaining: formatCurrency(navRemaining),
            },
            performance: {
              tvpi: formatMultiple(tvpi),
              dpi: formatMultiple(dpi),
              rvpi: formatMultiple(rvpi),
              ...(fundIrr && { netIrr: fundIrr }),
              quartile:
                tvpi >= 2.0
                  ? "Top Quartile"
                  : tvpi >= 1.5
                    ? "Second Quartile"
                    : tvpi >= 1.0
                      ? "Third Quartile"
                      : "Bottom Quartile",
            },
          }, null, 2),
        },
      ],
    };
  }
);

// ---------- Portfolio Company Monitoring ----------
server.tool(
  "portfolio_company_monitor",
  "Monitor and assess a PE portfolio company's operating performance",
  {
    companyName: z.string(),
    entryDate: z.string().describe("Investment date (YYYY-MM-DD)"),
    entryEV: z.number().positive().describe("Entry enterprise value"),
    entryEbitda: z.number().describe("Entry EBITDA"),
    currentRevenue: z.number().positive().describe("Current LTM revenue"),
    currentEbitda: z.number().describe("Current LTM EBITDA"),
    currentNetDebt: z.number().describe("Current net debt"),
    entryEquity: z.number().positive().describe("Equity invested at entry"),
    revenueAtEntry: z.number().positive().describe("Revenue at entry"),
  },
  async (params) => {
    const {
      companyName, entryDate, entryEV, entryEbitda, currentRevenue,
      currentEbitda, currentNetDebt, entryEquity, revenueAtEntry,
    } = params;

    const entryMultiple = entryEV / entryEbitda;
    const currentEV = currentEbitda * entryMultiple; // maintain entry multiple
    const currentEquityValue = currentEV - currentNetDebt;
    const moic = currentEquityValue / entryEquity;

    const revenueGrowth = (currentRevenue - revenueAtEntry) / revenueAtEntry;
    const ebitdaGrowth = (currentEbitda - entryEbitda) / Math.abs(entryEbitda);
    const marginExpansion =
      currentEbitda / currentRevenue - entryEbitda / revenueAtEntry;

    return {
      content: [
        {
          type: "text" as const,
          text: JSON.stringify({
            company: companyName,
            entryDate,
            entryMetrics: {
              enterpriseValue: formatCurrency(entryEV),
              ebitda: formatCurrency(entryEbitda),
              entryMultiple: formatMultiple(entryMultiple),
              equityInvested: formatCurrency(entryEquity),
              ebitdaMargin: formatPercent(entryEbitda / revenueAtEntry),
            },
            currentMetrics: {
              revenue: formatCurrency(currentRevenue),
              ebitda: formatCurrency(currentEbitda),
              ebitdaMargin: formatPercent(currentEbitda / currentRevenue),
              impliedEV: formatCurrency(currentEV),
              netDebt: formatCurrency(currentNetDebt),
              equityValue: formatCurrency(currentEquityValue),
            },
            valueCreation: {
              revenueGrowth: formatPercent(revenueGrowth),
              ebitdaGrowth: formatPercent(ebitdaGrowth),
              marginExpansion: `${(marginExpansion * 100).toFixed(0)} bps`,
              currentMOIC: formatMultiple(moic),
              status: moic >= 2.0 ? "ON TRACK" : moic >= 1.0 ? "MONITOR" : "AT RISK",
            },
          }, null, 2),
        },
      ],
    };
  }
);

// ---------- Carried Interest Calculator ----------
server.tool(
  "carried_interest",
  "Calculate GP carried interest (carry) under European or American waterfall",
  {
    totalCommitted: z.number().positive().describe("Total fund committed capital"),
    totalDistributed: z.number().describe("Total distributions to date"),
    gpCommitment: z.number().describe("GP co-investment amount"),
    preferredReturn: z.number().default(0.08).describe("Preferred return hurdle (e.g. 0.08)"),
    carryRate: z.number().default(0.20).describe("Carried interest rate (e.g. 0.20)"),
    catchUpRate: z.number().default(1.0).describe("GP catch-up rate (0-1, where 1 = 100% to GP)"),
    yearsElapsed: z.number().positive().describe("Years since fund inception"),
  },
  async (params) => {
    const {
      totalCommitted, totalDistributed, gpCommitment,
      preferredReturn, carryRate, catchUpRate, yearsElapsed,
    } = params;

    const lpCommitment = totalCommitted - gpCommitment;
    const prefReturnAmount = lpCommitment * (Math.pow(1 + preferredReturn, yearsElapsed) - 1);
    const returnOfCapital = lpCommitment;
    const tier1 = returnOfCapital + prefReturnAmount; // LP gets capital + pref

    let lpDistribution: number;
    let gpCarry: number;
    let gpCatchUp: number;

    if (totalDistributed <= returnOfCapital) {
      // Still returning capital
      lpDistribution = totalDistributed;
      gpCarry = 0;
      gpCatchUp = 0;
    } else if (totalDistributed <= tier1) {
      // Paying preferred return
      lpDistribution = totalDistributed;
      gpCarry = 0;
      gpCatchUp = 0;
    } else {
      // Above hurdle — calculate catch-up and carry
      const excessAboveHurdle = totalDistributed - tier1;
      const catchUpNeeded = (tier1 - returnOfCapital) * (carryRate / (1 - carryRate));
      gpCatchUp = Math.min(excessAboveHurdle * catchUpRate, catchUpNeeded);

      const remainingAfterCatchUp = Math.max(0, excessAboveHurdle - gpCatchUp / catchUpRate);
      gpCarry = gpCatchUp + remainingAfterCatchUp * carryRate;
      lpDistribution = totalDistributed - gpCarry;
    }

    return {
      content: [
        {
          type: "text" as const,
          text: JSON.stringify({
            waterfall: {
              totalDistributed: formatCurrency(totalDistributed),
              returnOfCapital: formatCurrency(returnOfCapital),
              preferredReturn: formatCurrency(prefReturnAmount),
              hurdleAmount: formatCurrency(tier1),
            },
            distribution: {
              lpDistribution: formatCurrency(lpDistribution),
              gpCarriedInterest: formatCurrency(gpCarry),
              gpCarryAsPercent: formatPercent(gpCarry / totalDistributed),
              netMultiple: formatMultiple(totalDistributed / totalCommitted),
            },
            terms: {
              preferredReturn: formatPercent(preferredReturn),
              carryRate: formatPercent(carryRate),
              yearsElapsed,
            },
          }, null, 2),
        },
      ],
    };
  }
);

// ---------- Due Diligence Checklist ----------
server.tool(
  "due_diligence_scorecard",
  "Score a PE target across key due diligence dimensions",
  {
    companyName: z.string(),
    scores: z.object({
      marketPosition: z.number().min(1).max(5).describe("Market position & competitive moat (1-5)"),
      revenueQuality: z.number().min(1).max(5).describe("Revenue quality & recurring nature (1-5)"),
      managementTeam: z.number().min(1).max(5).describe("Management team quality (1-5)"),
      growthProfile: z.number().min(1).max(5).describe("Organic growth profile (1-5)"),
      marginProfile: z.number().min(1).max(5).describe("Margin profile & expansion potential (1-5)"),
      debtCapacity: z.number().min(1).max(5).describe("Debt capacity & cash generation (1-5)"),
      exitOptions: z.number().min(1).max(5).describe("Exit optionality (1-5)"),
      esgRisk: z.number().min(1).max(5).describe("ESG / regulatory risk profile (1-5, higher = lower risk)"),
    }).describe("Scores for each DD dimension (1=poor, 5=excellent)"),
  },
  async ({ companyName, scores }) => {
    const values = Object.values(scores);
    const overall = values.reduce((a, b) => a + b, 0) / values.length;

    const dimensionDetails = Object.entries(scores).map(([key, score]) => ({
      dimension: key.replace(/([A-Z])/g, " $1").replace(/^./, (s) => s.toUpperCase()),
      score,
      rating:
        score >= 4.5 ? "Excellent" :
        score >= 3.5 ? "Good" :
        score >= 2.5 ? "Adequate" :
        score >= 1.5 ? "Concerning" : "Poor",
    }));

    return {
      content: [
        {
          type: "text" as const,
          text: JSON.stringify({
            company: companyName,
            overallScore: overall.toFixed(1),
            recommendation:
              overall >= 4.0
                ? "STRONG BUY"
                : overall >= 3.0
                  ? "PROCEED WITH CAUTION"
                  : "PASS",
            dimensions: dimensionDetails,
            redFlags: dimensionDetails
              .filter((d) => d.score <= 2)
              .map((d) => d.dimension),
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
