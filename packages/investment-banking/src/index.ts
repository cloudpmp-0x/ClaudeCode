#!/usr/bin/env node
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";
import {
  npv,
  irr,
  wacc,
  formatCurrency,
  formatPercent,
  formatMultiple,
} from "@financial-services/financial-analysis/utils.js";

const server = new McpServer({
  name: "investment-banking",
  version: "1.0.0",
});

// ---------- DCF Valuation ----------
server.tool(
  "dcf_valuation",
  "Perform a Discounted Cash Flow (DCF) valuation with terminal value",
  {
    freeCashFlows: z.array(z.number()).describe("Projected free cash flows for each year"),
    terminalGrowthRate: z.number().describe("Long-term perpetual growth rate (e.g. 0.025 for 2.5%)"),
    discountRate: z.number().describe("WACC or appropriate discount rate"),
    netDebt: z.number().default(0).describe("Net debt to subtract from enterprise value"),
    sharesOutstanding: z.number().positive().default(1).describe("Diluted shares outstanding"),
  },
  async ({ freeCashFlows, terminalGrowthRate, discountRate, netDebt, sharesOutstanding }) => {
    const lastFCF = freeCashFlows[freeCashFlows.length - 1];
    const terminalValue =
      (lastFCF * (1 + terminalGrowthRate)) / (discountRate - terminalGrowthRate);

    const pvFCFs = freeCashFlows.map(
      (cf, t) => cf / Math.pow(1 + discountRate, t + 1)
    );
    const pvTerminal =
      terminalValue / Math.pow(1 + discountRate, freeCashFlows.length);

    const enterpriseValue = pvFCFs.reduce((a, b) => a + b, 0) + pvTerminal;
    const equityValue = enterpriseValue - netDebt;
    const pricePerShare = equityValue / sharesOutstanding;

    return {
      content: [
        {
          type: "text" as const,
          text: JSON.stringify({
            enterpriseValue: formatCurrency(enterpriseValue),
            equityValue: formatCurrency(equityValue),
            pricePerShare: formatCurrency(pricePerShare),
            terminalValue: formatCurrency(terminalValue),
            pvOfFCFs: formatCurrency(pvFCFs.reduce((a, b) => a + b, 0)),
            pvOfTerminalValue: formatCurrency(pvTerminal),
            terminalValuePctOfEV: formatPercent(pvTerminal / enterpriseValue),
            assumptions: {
              discountRate: formatPercent(discountRate),
              terminalGrowthRate: formatPercent(terminalGrowthRate),
              projectionYears: freeCashFlows.length,
            },
          }, null, 2),
        },
      ],
    };
  }
);

// ---------- Comparable Company Analysis ----------
server.tool(
  "comparable_company_analysis",
  "Analyze valuation multiples across comparable companies (comps)",
  {
    companies: z.array(
      z.object({
        name: z.string(),
        enterpriseValue: z.number(),
        revenue: z.number(),
        ebitda: z.number(),
        netIncome: z.number(),
      })
    ).describe("Array of comparable company financial data"),
    targetRevenue: z.number().describe("Target company revenue"),
    targetEbitda: z.number().describe("Target company EBITDA"),
    targetNetIncome: z.number().describe("Target company net income"),
  },
  async ({ companies, targetRevenue, targetEbitda, targetNetIncome }) => {
    const multiples = companies.map((c) => ({
      name: c.name,
      evRevenue: c.enterpriseValue / c.revenue,
      evEbitda: c.enterpriseValue / c.ebitda,
      peRatio: c.enterpriseValue / c.netIncome,
    }));

    const avg = (arr: number[]) => arr.reduce((a, b) => a + b, 0) / arr.length;
    const median = (arr: number[]) => {
      const sorted = [...arr].sort((a, b) => a - b);
      const mid = Math.floor(sorted.length / 2);
      return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
    };

    const evRevArr = multiples.map((m) => m.evRevenue);
    const evEbitdaArr = multiples.map((m) => m.evEbitda);
    const peArr = multiples.map((m) => m.peRatio);

    const impliedValuation = {
      evRevenueMedian: formatCurrency(median(evRevArr) * targetRevenue),
      evRevenueAvg: formatCurrency(avg(evRevArr) * targetRevenue),
      evEbitdaMedian: formatCurrency(median(evEbitdaArr) * targetEbitda),
      evEbitdaAvg: formatCurrency(avg(evEbitdaArr) * targetEbitda),
      peMedian: formatCurrency(median(peArr) * targetNetIncome),
      peAvg: formatCurrency(avg(peArr) * targetNetIncome),
    };

    return {
      content: [
        {
          type: "text" as const,
          text: JSON.stringify({
            companyMultiples: multiples.map((m) => ({
              name: m.name,
              "EV/Revenue": formatMultiple(m.evRevenue),
              "EV/EBITDA": formatMultiple(m.evEbitda),
              "P/E": formatMultiple(m.peRatio),
            })),
            medians: {
              "EV/Revenue": formatMultiple(median(evRevArr)),
              "EV/EBITDA": formatMultiple(median(evEbitdaArr)),
              "P/E": formatMultiple(median(peArr)),
            },
            impliedValuation,
          }, null, 2),
        },
      ],
    };
  }
);

// ---------- LBO Model ----------
server.tool(
  "lbo_model",
  "Run a simplified Leveraged Buyout (LBO) model",
  {
    purchasePrice: z.number().positive().describe("Total acquisition price"),
    equityPct: z.number().min(0).max(1).describe("Equity contribution as % of purchase price"),
    debtInterestRate: z.number().describe("Interest rate on debt"),
    projectedEbitda: z.array(z.number()).describe("Projected EBITDA for each holding year"),
    exitMultiple: z.number().positive().describe("Exit EV/EBITDA multiple"),
    holdingPeriod: z.number().int().positive().describe("Holding period in years"),
    annualDebtPaydown: z.number().default(0).describe("Annual debt amortization"),
  },
  async (params) => {
    const {
      purchasePrice, equityPct, debtInterestRate, projectedEbitda,
      exitMultiple, holdingPeriod, annualDebtPaydown,
    } = params;

    const equityInvested = purchasePrice * equityPct;
    let debtBalance = purchasePrice * (1 - equityPct);
    const yearlyData: Array<{
      year: number;
      ebitda: string;
      interestExpense: string;
      debtPaydown: string;
      endingDebt: string;
    }> = [];

    for (let y = 0; y < holdingPeriod; y++) {
      const ebitda = projectedEbitda[y] ?? projectedEbitda[projectedEbitda.length - 1];
      const interest = debtBalance * debtInterestRate;
      const paydown = Math.min(annualDebtPaydown, debtBalance);
      debtBalance -= paydown;
      yearlyData.push({
        year: y + 1,
        ebitda: formatCurrency(ebitda),
        interestExpense: formatCurrency(interest),
        debtPaydown: formatCurrency(paydown),
        endingDebt: formatCurrency(debtBalance),
      });
    }

    const exitEbitda = projectedEbitda[holdingPeriod - 1] ?? projectedEbitda[projectedEbitda.length - 1];
    const exitEV = exitEbitda * exitMultiple;
    const equityProceeds = exitEV - debtBalance;
    const moic = equityProceeds / equityInvested;

    const cashFlows = [-equityInvested, ...Array(holdingPeriod - 1).fill(0), equityProceeds];
    const dealIrr = irr(cashFlows);

    return {
      content: [
        {
          type: "text" as const,
          text: JSON.stringify({
            summary: {
              purchasePrice: formatCurrency(purchasePrice),
              equityInvested: formatCurrency(equityInvested),
              initialDebt: formatCurrency(purchasePrice * (1 - equityPct)),
              exitEnterpriseValue: formatCurrency(exitEV),
              equityProceeds: formatCurrency(equityProceeds),
              moic: formatMultiple(moic),
              irr: formatPercent(dealIrr),
              holdingPeriod: `${holdingPeriod} years`,
            },
            yearlyData,
          }, null, 2),
        },
      ],
    };
  }
);

// ---------- M&A Accretion/Dilution ----------
server.tool(
  "merger_accretion_dilution",
  "Analyze EPS accretion or dilution in an M&A transaction",
  {
    acquirerEps: z.number().describe("Acquirer's current EPS"),
    acquirerShares: z.number().positive().describe("Acquirer's shares outstanding"),
    acquirerPE: z.number().positive().describe("Acquirer's P/E ratio"),
    targetEps: z.number().describe("Target's current EPS"),
    targetShares: z.number().positive().describe("Target's shares outstanding"),
    offerPricePerShare: z.number().positive().describe("Offer price per target share"),
    synergies: z.number().default(0).describe("Annual pre-tax cost synergies"),
    taxRate: z.number().default(0.21).describe("Tax rate applied to synergies"),
    pctCash: z.number().min(0).max(1).default(0).describe("Portion paid in cash (0-1)"),
    cashInterestRate: z.number().default(0.05).describe("Interest rate on cash financing"),
  },
  async (params) => {
    const {
      acquirerEps, acquirerShares, acquirerPE, targetEps, targetShares,
      offerPricePerShare, synergies, taxRate, pctCash, cashInterestRate,
    } = params;

    const totalDealValue = offerPricePerShare * targetShares;
    const cashPortion = totalDealValue * pctCash;
    const stockPortion = totalDealValue * (1 - pctCash);

    const acquirerPrice = acquirerEps * acquirerPE;
    const newSharesIssued = stockPortion / acquirerPrice;

    const combinedEarnings =
      acquirerEps * acquirerShares +
      targetEps * targetShares +
      synergies * (1 - taxRate) -
      cashPortion * cashInterestRate * (1 - taxRate);

    const combinedShares = acquirerShares + newSharesIssued;
    const proFormaEps = combinedEarnings / combinedShares;
    const accretionDilution = (proFormaEps - acquirerEps) / acquirerEps;

    return {
      content: [
        {
          type: "text" as const,
          text: JSON.stringify({
            dealMetrics: {
              totalDealValue: formatCurrency(totalDealValue),
              cashPortion: formatCurrency(cashPortion),
              stockPortion: formatCurrency(stockPortion),
              newSharesIssued: Math.round(newSharesIssued).toLocaleString(),
              premiumPaid: formatPercent(
                offerPricePerShare / (targetEps * acquirerPE) - 1
              ),
            },
            epsAnalysis: {
              acquirerStandaloneEps: formatCurrency(acquirerEps),
              proFormaEps: formatCurrency(proFormaEps),
              accretionDilution: formatPercent(accretionDilution),
              verdict: accretionDilution > 0 ? "ACCRETIVE" : "DILUTIVE",
            },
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
