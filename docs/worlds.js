// The six projects, from the inner orbit outwards. Order matches ORBITS in
// engine.js. To feature another project, edit this file and run `npm run build`.
const GITHUB = 'https://github.com/Helios337/';

export const WORLDS = [
  {
    short: 'Goal Portal',
    name: 'Goal Setting & Tracking Portal',
    url: `${GITHUB}In-House-Goal-Setting-Tracking-Portal`,
    text: 'Internal OKR platform with manager approvals, quarterly check-ins and KPI cascading, updated in real time.',
    stack: 'FastAPI, Next.js, PostgreSQL, Redis, Docker',
    color: '#8E1537',
  },
  {
    short: 'Live Market',
    name: 'Live Market Dashboard',
    url: `${GITHUB}live-market-dashboard`,
    text: 'Real-time market data with order-book tracking, rolling metrics and paper-trading P&L.',
    stack: 'Python, FastAPI, WebSockets, React, Redis, PostgreSQL',
    color: '#0B5D5E',
  },
  {
    short: 'Prediction Market',
    name: 'Prediction Market Platform',
    url: `${GITHUB}Kalshi-clone`,
    text: 'Binary markets, portfolio management and a WebSocket-based order-matching engine.',
    stack: 'TypeScript, Bun, React, SQLite, WebSockets, Supabase',
    color: '#3B2A9B',
  },
  {
    short: 'LLM Observability',
    name: 'LLM Observability',
    url: `${GITHUB}llm_observability`,
    text: 'Evaluation harness for LLM apps: metrics logging, rule-based checks and LLM-as-a-judge, on one dashboard.',
    stack: 'Python, FastAPI, LLM APIs',
    color: '#A3195B',
  },
  {
    short: 'Power Market',
    name: 'Power Market Analytics',
    url: `${GITHUB}power-market-analytics`,
    text: 'Energy demand and price warehouse built on a PostgreSQL star schema and Python ETL.',
    stack: 'Python, PostgreSQL, SQL',
    color: '#0F4C9C',
  },
  {
    short: 'FinFlow',
    name: 'FinFlow',
    url: `${GITHUB}FinFlow`,
    text: 'Financial operations platform with three-way reconciliation, eight automated controls and a guarded SQL copilot.',
    stack: 'Python, FastAPI, PostgreSQL, Power BI, Excel',
    color: '#1F5B2E',
  },
];
