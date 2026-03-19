import { randomUUID } from "crypto";
import {
  npv,
  irr,
  wacc,
  cagr,
  presentValue,
  futureValue,
  standardDeviation,
  sharpeRatio,
  formatCurrency,
  formatPercent,
} from "@financial-services/financial-analysis/utils.js";

export type TaskStatus = "pending" | "running" | "completed" | "failed";

export type TaskType =
  | "npv"
  | "irr"
  | "wacc"
  | "cagr"
  | "dcf_valuation"
  | "lbo_model"
  | "portfolio_risk"
  | "retirement_plan"
  | "batch_analysis";

export interface Task {
  id: string;
  type: TaskType;
  params: Record<string, unknown>;
  status: TaskStatus;
  createdAt: string;
  startedAt?: string;
  completedAt?: string;
  result?: unknown;
  error?: string;
}

/** In-memory task store — swap for Redis/Cloud Tasks/DB in production */
const tasks = new Map<string, Task>();

export function enqueueTask(type: TaskType, params: Record<string, unknown>): Task {
  const task: Task = {
    id: randomUUID(),
    type,
    params,
    status: "pending",
    createdAt: new Date().toISOString(),
  };
  tasks.set(task.id, task);
  // Fire-and-forget execution
  Promise.resolve().then(() => runTask(task.id));
  return task;
}

export function getTask(id: string): Task | undefined {
  return tasks.get(id);
}

export function listTasks(filter?: { status?: TaskStatus; type?: TaskType }): Task[] {
  const all = Array.from(tasks.values());
  if (!filter) return all;
  return all.filter((t) => {
    if (filter.status && t.status !== filter.status) return false;
    if (filter.type && t.type !== filter.type) return false;
    return true;
  });
}

export function cancelTask(id: string): boolean {
  const task = tasks.get(id);
  if (!task || task.status !== "pending") return false;
  task.status = "failed";
  task.error = "Cancelled by user";
  task.completedAt = new Date().toISOString();
  return true;
}

async function runTask(id: string): Promise<void> {
  const task = tasks.get(id);
  if (!task) return;

  task.status = "running";
  task.startedAt = new Date().toISOString();

  try {
    task.result = await executeTask(task);
    task.status = "completed";
  } catch (err) {
    task.status = "failed";
    task.error = err instanceof Error ? err.message : String(err);
  } finally {
    task.completedAt = new Date().toISOString();
  }
}

// ---- Financial computation dispatch ----

async function executeTask(task: Task): Promise<unknown> {
  const p = task.params;

  switch (task.type) {
    case "npv": {
      const cashFlows = p.cashFlows as number[];
      const discountRate = p.discountRate as number;
      const result = npv(cashFlows, discountRate);
      return { npv: result, formatted: formatCurrency(result) };
    }

    case "irr": {
      const cashFlows = p.cashFlows as number[];
      const result = irr(cashFlows);
      return { irr: result, formatted: formatPercent(result) };
    }

    case "wacc": {
      const result = wacc(
        p.equityWeight as number,
        p.costOfEquity as number,
        p.debtWeight as number,
        p.costOfDebt as number,
        p.taxRate as number
      );
      return { wacc: result, formatted: formatPercent(result) };
    }

    case "cagr": {
      const result = cagr(
        p.beginningValue as number,
        p.endingValue as number,
        p.years as number
      );
      return { cagr: result, formatted: formatPercent(result) };
    }

    case "dcf_valuation": {
      const cashFlows = p.cashFlows as number[];
      const discountRate = p.discountRate as number;
      const terminalGrowthRate = (p.terminalGrowthRate as number) ?? 0.025;
      const lastCF = cashFlows[cashFlows.length - 1];
      const terminalValue =
        (lastCF * (1 + terminalGrowthRate)) / (discountRate - terminalGrowthRate);
      const pvTerminal = presentValue(terminalValue, discountRate, cashFlows.length);
      const pvCashFlows = npv(cashFlows, discountRate);
      const enterpriseValue = pvCashFlows + pvTerminal;
      return {
        enterpriseValue,
        pvCashFlows,
        pvTerminal,
        terminalValue,
        formatted: formatCurrency(enterpriseValue),
      };
    }

    case "lbo_model": {
      const purchasePrice = p.purchasePrice as number;
      const debtPct = (p.debtPct as number) ?? 0.6;
      const ebitdaEntryMultiple = (p.ebitdaEntryMultiple as number) ?? 7;
      const ebitdaExitMultiple = (p.ebitdaExitMultiple as number) ?? 8;
      const revenueGrowth = (p.revenueGrowth as number) ?? 0.05;
      const holdingYears = (p.holdingYears as number) ?? 5;
      const equityInvested = purchasePrice * (1 - debtPct);
      const entryEbitda = purchasePrice / ebitdaEntryMultiple;
      const exitEbitda = entryEbitda * Math.pow(1 + revenueGrowth, holdingYears);
      const exitEV = exitEbitda * ebitdaExitMultiple;
      const debtRepaid = purchasePrice * debtPct * 0.4;
      const exitEquity = exitEV - (purchasePrice * debtPct - debtRepaid);
      const moic = exitEquity / equityInvested;
      const irrResult = irr([
        -equityInvested,
        ...Array(holdingYears - 1).fill(0),
        exitEquity,
      ]);
      return {
        equityInvested: formatCurrency(equityInvested),
        exitEquity: formatCurrency(exitEquity),
        moic: `${moic.toFixed(2)}x`,
        irr: formatPercent(irrResult),
        holdingYears,
      };
    }

    case "portfolio_risk": {
      const returns = p.returns as number[];
      const riskFreeRate = (p.riskFreeRate as number) ?? 0.04 / 12;
      const sd = standardDeviation(returns);
      const sr = sharpeRatio(returns, riskFreeRate);
      const meanReturn = returns.reduce((a, b) => a + b, 0) / returns.length;
      const annualizedReturn = meanReturn * 12;
      const annualizedVol = sd * Math.sqrt(12);
      const var95 = meanReturn - 1.645 * sd;
      return {
        annualizedReturn: formatPercent(annualizedReturn),
        annualizedVolatility: formatPercent(annualizedVol),
        sharpeRatio: sr.toFixed(2),
        valueAtRisk95: formatPercent(var95),
      };
    }

    case "retirement_plan": {
      const currentAge = p.currentAge as number;
      const retirementAge = (p.retirementAge as number) ?? 65;
      const currentSavings = (p.currentSavings as number) ?? 0;
      const annualContribution = (p.annualContribution as number) ?? 0;
      const expectedReturn = (p.expectedReturn as number) ?? 0.07;
      const yearsToRetirement = retirementAge - currentAge;
      const fvSavings = futureValue(currentSavings, expectedReturn, yearsToRetirement);
      const fvContributions =
        annualContribution *
        ((Math.pow(1 + expectedReturn, yearsToRetirement) - 1) / expectedReturn);
      const totalAtRetirement = fvSavings + fvContributions;
      const annualWithdrawal = totalAtRetirement * 0.04;
      return {
        projectedNestEgg: formatCurrency(totalAtRetirement),
        estimatedAnnualIncome: formatCurrency(annualWithdrawal),
        yearsToRetirement,
      };
    }

    case "batch_analysis": {
      const subtasks = p.tasks as Array<{ type: TaskType; params: Record<string, unknown> }>;
      const results = await Promise.allSettled(
        subtasks.map((st) => executeTask({ ...task, type: st.type, params: st.params }))
      );
      return results.map((r, i) =>
        r.status === "fulfilled"
          ? { task: subtasks[i].type, result: r.value }
          : { task: subtasks[i].type, error: (r as PromiseRejectedResult).reason?.message ?? "failed" }
      );
    }

    default:
      throw new Error(`Unknown task type: ${(task as Task).type}`);
  }
}
