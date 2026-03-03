# Financial Services MCP Plugins

A suite of Model Context Protocol (MCP) servers that provide financial analysis tools for Claude Code.

## Architecture

```
financial-services-plugins/
├── packages/
│   ├── financial-analysis/   # Core — shared utilities & base tools (required)
│   ├── investment-banking/   # DCF, M&A, LBO, comps
│   ├── equity-research/      # Valuation, ratios, screening
│   ├── private-equity/       # Fund performance, carry, due diligence
│   └── wealth-management/    # Portfolio optimization, risk, retirement
├── .mcp.json                 # Claude Code MCP server configuration
└── tsconfig.base.json
```

## Setup

```bash
npm install
npm run build
```

## Available Tools

### financial-analysis (core)
| Tool | Description |
|------|-------------|
| `npv` | Net Present Value |
| `irr` | Internal Rate of Return |
| `wacc` | Weighted Average Cost of Capital |
| `cagr` | Compound Annual Growth Rate |
| `present_value` | Present Value of future cash flow |
| `future_value` | Future Value of present cash flow |
| `gordon_growth_model` | Dividend Discount Model |
| `sharpe_ratio` | Risk-adjusted return |

### investment-banking
| Tool | Description |
|------|-------------|
| `dcf_valuation` | Discounted Cash Flow with terminal value |
| `comparable_company_analysis` | Valuation multiples across comps |
| `lbo_model` | Leveraged Buyout modeling |
| `merger_accretion_dilution` | M&A EPS impact analysis |

### equity-research
| Tool | Description |
|------|-------------|
| `financial_ratio_analysis` | Profitability, liquidity, leverage, efficiency ratios |
| `stock_valuation` | Multi-method valuation (DDM, P/E, EV/EBITDA, PEG) |
| `earnings_growth_analysis` | Historical & projected EPS trajectory |
| `sector_comparison` | Stock vs. sector average benchmarking |

### private-equity
| Tool | Description |
|------|-------------|
| `fund_performance` | LP metrics: IRR, TVPI, DPI, RVPI |
| `portfolio_company_monitor` | Operating performance tracking |
| `carried_interest` | GP carry waterfall calculation |
| `due_diligence_scorecard` | Multi-dimension DD scoring |

### wealth-management
| Tool | Description |
|------|-------------|
| `portfolio_optimization` | Asset allocation by risk profile & age |
| `portfolio_risk_analysis` | VaR, Sharpe, Sortino, max drawdown |
| `retirement_planner` | Accumulation & decumulation projections |
| `tax_loss_harvesting` | Identify harvesting opportunities |

## Usage with Claude Code

The `.mcp.json` file auto-configures all servers. After building, Claude Code will detect and connect to the servers automatically. You can then ask Claude to use any tool naturally:

> "Run a DCF valuation with these projected cash flows: 10M, 12M, 14M, 16M, 18M, using a 10% discount rate and 2.5% terminal growth."

> "Analyze my portfolio risk given these monthly returns..."

> "Calculate carried interest for a $500M fund with 1.8x TVPI."

## Snake Game

A minimal classic Snake implementation is available at `packages/snake-game`.

Run locally:

```bash
npm run start:snake
```

Then open `http://localhost:4173`.

Manual verification checklist:
- Arrow keys + WASD move the snake.
- Eating food increases score and snake length.
- Hitting a wall or the snake body triggers game-over.
- Restart button resets score, snake position, and food.
