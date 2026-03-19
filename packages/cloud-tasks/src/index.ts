#!/usr/bin/env node
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";
import {
  enqueueTask,
  getTask,
  listTasks,
  cancelTask,
  type TaskType,
  type TaskStatus,
} from "./task-queue.js";

const server = new McpServer({
  name: "cloud-tasks",
  version: "1.0.0",
});

// ---------- Enqueue Task ----------
server.tool(
  "enqueue_task",
  "Submit a financial analysis task for asynchronous cloud execution. Returns a task ID for polling.",
  {
    type: z
      .enum([
        "npv",
        "irr",
        "wacc",
        "cagr",
        "dcf_valuation",
        "lbo_model",
        "portfolio_risk",
        "retirement_plan",
        "batch_analysis",
      ])
      .describe("Task type to execute"),
    params: z
      .record(z.string(), z.unknown())
      .describe("Parameters for the task (same as the synchronous tool)"),
  },
  async ({ type, params }) => {
    const task = enqueueTask(type as TaskType, params as Record<string, unknown>);
    return {
      content: [
        {
          type: "text" as const,
          text: JSON.stringify(
            {
              taskId: task.id,
              status: task.status,
              type: task.type,
              createdAt: task.createdAt,
              message: "Task enqueued. Use get_task_status to poll for results.",
            },
            null,
            2
          ),
        },
      ],
    };
  }
);

// ---------- Get Task Status ----------
server.tool(
  "get_task_status",
  "Poll the status and result of a previously submitted cloud task",
  {
    taskId: z.string().uuid().describe("Task ID returned by enqueue_task"),
  },
  async ({ taskId }) => {
    const task = getTask(taskId);
    if (!task) {
      return {
        content: [
          {
            type: "text" as const,
            text: JSON.stringify({ error: `Task ${taskId} not found` }, null, 2),
          },
        ],
      };
    }
    return {
      content: [
        {
          type: "text" as const,
          text: JSON.stringify(task, null, 2),
        },
      ],
    };
  }
);

// ---------- List Tasks ----------
server.tool(
  "list_tasks",
  "List all cloud tasks, optionally filtered by status or type",
  {
    status: z
      .enum(["pending", "running", "completed", "failed"])
      .optional()
      .describe("Filter by task status"),
    type: z
      .enum([
        "npv",
        "irr",
        "wacc",
        "cagr",
        "dcf_valuation",
        "lbo_model",
        "portfolio_risk",
        "retirement_plan",
        "batch_analysis",
      ])
      .optional()
      .describe("Filter by task type"),
  },
  async ({ status, type }) => {
    const tasks = listTasks({
      status: status as TaskStatus | undefined,
      type: type as TaskType | undefined,
    });
    return {
      content: [
        {
          type: "text" as const,
          text: JSON.stringify(
            {
              count: tasks.length,
              tasks: tasks.map((t) => ({
                id: t.id,
                type: t.type,
                status: t.status,
                createdAt: t.createdAt,
                completedAt: t.completedAt,
              })),
            },
            null,
            2
          ),
        },
      ],
    };
  }
);

// ---------- Cancel Task ----------
server.tool(
  "cancel_task",
  "Cancel a pending cloud task before it starts executing",
  {
    taskId: z.string().uuid().describe("Task ID to cancel"),
  },
  async ({ taskId }) => {
    const cancelled = cancelTask(taskId);
    return {
      content: [
        {
          type: "text" as const,
          text: JSON.stringify(
            {
              taskId,
              cancelled,
              message: cancelled
                ? "Task cancelled successfully"
                : "Task could not be cancelled (already running or completed)",
            },
            null,
            2
          ),
        },
      ],
    };
  }
);

// ---------- Batch Submit ----------
server.tool(
  "batch_submit",
  "Submit multiple financial analysis tasks at once and get all task IDs",
  {
    tasks: z
      .array(
        z.object({
          type: z.enum([
            "npv",
            "irr",
            "wacc",
            "cagr",
            "dcf_valuation",
            "lbo_model",
            "portfolio_risk",
            "retirement_plan",
          ]),
          params: z.record(z.string(), z.unknown()),
        })
      )
      .describe("Array of tasks to submit"),
  },
  async ({ tasks }) => {
    const submitted = tasks.map(({ type, params }) =>
      enqueueTask(type as TaskType, params as Record<string, unknown>)
    );
    return {
      content: [
        {
          type: "text" as const,
          text: JSON.stringify(
            {
              submitted: submitted.length,
              tasks: submitted.map((t) => ({
                taskId: t.id,
                type: t.type,
                status: t.status,
                createdAt: t.createdAt,
              })),
              message: "All tasks enqueued. Use get_task_status to poll each task.",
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
