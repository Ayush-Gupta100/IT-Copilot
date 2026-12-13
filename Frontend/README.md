# IT Copilot — Frontend

Enterprise-grade Agentic RAG frontend for IT support. Employees chat with an AI assistant grounded in the internal knowledge base, manage tickets, and review approval requests; engineers and admins get operational tooling on top.

## Tech stack

React 19 · TypeScript · Vite · Tailwind CSS · shadcn/ui (Radix) · Lucide React · Zustand · TanStack Query · React Router · React Hook Form · Zod · Axios · Vitest + React Testing Library

## Quick start

```bash
npm install
cp .env.example .env   # defaults run against the built-in mock API adapter
npm run dev            # http://localhost:3000
```

Demo accounts (mock mode, any password): `admin@company.com`, `engineer@company.com`, `jane.employee@company.com`.

## Going live against the Flask backend

Set in `.env`:

```ini
VITE_API_BASE_URL=http://localhost:5000/api/v1
VITE_USE_MOCK_API=false
```

All traffic then goes through the centralized Axios client (`src/services/api-client.ts`) with JWT attach + single-flight refresh-on-401. Chat streaming consumes `GET /chat/conversations/:id/stream` (SSE) — agent states shown in the UI come **only** from backend events.

### API contract implemented

```
POST /auth/login            POST /auth/refresh        POST /auth/logout        GET /auth/me
POST /chat/conversations    GET  /chat/conversations  GET  /chat/conversations/:id
POST /chat/conversations/:id/messages                 GET  /chat/conversations/:id/stream (SSE)
POST /documents             GET  /documents           GET  /documents/:id      DELETE /documents/:id
GET  /tickets               POST /tickets             GET  /tickets/:id        PATCH /tickets/:id
GET  /approvals             POST /approvals/:id/approve   POST /approvals/:id/reject
GET  /admin/analytics       GET  /admin/audit-logs
```

Responses use the standard envelope `{ success, data }` (see `src/types/index.ts`).

## Environment variables

| Variable | Default | Description |
|---|---|---|
| `VITE_API_BASE_URL` | `http://localhost:5000/api/v1` | Backend API base URL |
| `VITE_APP_NAME` | `IT Copilot` | UI display name |
| `VITE_APP_URL` | `http://localhost:3000` | Public frontend URL |
| `VITE_PORT` | `3000` | Dev server port |
| `VITE_USE_MOCK_API` | `true` | Use the temporary mock adapter (`src/services/mock-api.ts`) instead of the live backend |
| `VITE_SSE_ENABLED` | `true` | Enable SSE chat streaming |
| `VITE_DEFAULT_PAGE_SIZE` | `20` | Default pagination size |
| `VITE_MAX_FILE_SIZE_MB` | `25` | Max document upload size |
| `VITE_ALLOWED_FILE_TYPES` | `pdf,docx,txt` | Allowed upload extensions |

## Architecture

Feature-based (`src/features/*`), each feature owns its components, hooks, API calls and schemas:

```
src/
├── app/            App.tsx · router.tsx · providers.tsx
├── components/     ui/ (shadcn) · layout/ · sidebar/ · common/
├── features/       authentication · dashboard · chat · knowledge-base
│                   tickets · approvals · analytics · administration
├── services/       api-client.ts + per-domain API modules + mock-api.ts (dev only)
├── stores/         auth · theme · ui (Zustand)
├── types/ lib/ utils/ hooks/
└── main.tsx
```

- **Server state** → TanStack Query. **Client state** → Zustand. Forms → React Hook Form + Zod.
- **Security**: protected routes + role-aware navigation (UI only — the backend always authorizes), sanitized markdown rendering, no API keys in the client, tokens in session storage with refresh flow, session-expiry banner + redirect.

## Scripts

```bash
npm run dev          # dev server
npm run build        # typecheck + production build
npm run typecheck    # tsc --noEmit
npm run lint         # eslint
npm test             # vitest (auth, routes, chat streaming, KB, tickets, approvals, API errors)
npm run test:coverage
```

## Mock adapter

`src/services/mock-api.ts` is a clearly separated temporary adapter implementing the exact backend contract (including SSE-style streaming) for development before the backend is available. Set `VITE_USE_MOCK_API=false` to switch to the live backend; the adapter can then be deleted.
