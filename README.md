# IT Copilot — Agentic AI IT-Support Platform

Enterprise IT helpdesk copilot: employees ask questions in chat, the system retrieves answers from company documents (RAG), proposes actions (password reset, access request, ticket…), routes sensitive actions through **human approval**, and escalates unresolved issues to tickets.

```
React 3000 ──Bearer JWT──▶ Flask 5000 (/api/v1) ──X-AI-Service-Key──▶ FastAPI AI 8001
                              │  ├─▶ PostgreSQL (auth, chat, documents metadata, tickets, approvals, audit)
                              │  ├─▶ Redis + Celery (ingestion coordination, expiry/cleanup jobs)
                              │  └─▶ AI: LangGraph (classify → route → RAG/tools/approval/escalate)
                              │           └─▶ LlamaIndex chunking → ChromaDB vectors + BM25 (RRF)
                              └─▶ LLM: OpenRouter → Hugging Face fallback → extractive answer (no-key mode)
```

> **✅ Integration status (remediated 2026-12-12): YES (conditional).** The frontend now adapts to the Flask contract via `Frontend/src/services/backend-adapters.ts` (flat responses, snake_case, uppercase enums, SSE `token/done`+citations) and ships with `VITE_USE_MOCK_API=false`. Backend blockers D-07 (approvals list 500) and D-08 (escalation creating no ticket) are fixed with regression tests; streamed citations are persisted. Verified live end-to-end (real PG/Redis/Celery/Flask/FastAPI driven through the FE service layer): auth, document upload→indexed, streaming RAG with sources, tickets, escalation→approval→real ticket, admin. See the remediation addendum (§H) in [`docs/audit/INTEGRATION_AUDIT_REPORT.md`](docs/audit/INTEGRATION_AUDIT_REPORT.md). Caveats: run `flask db upgrade` once on a fresh database; no browser E2E yet; PDF/DOCX live ingestion unverified.

## Repository layout

| Path | Service | Stack |
|---|---|---|
| `Frontend/` | Web UI (only talks to Flask) | React 19 + TypeScript + Vite, Axios, TanStack Query, Zustand, Tailwind/Radix |
| `Backend/` | API + system of record | Flask 3, SQLAlchemy 2, PostgreSQL, Alembic, Flask-JWT-Extended (Argon2id, refresh rotation/blocklist), Redis, Celery, Gunicorn |
| `AI Services/` | Internal AI engine (never exposed to browser) | FastAPI, LlamaIndex, ChromaDB, BM25 (`rank-bm25`), LangGraph, pypdf/python-docx |

Each service has its own README/`requirements`/`Dockerfile`/`.env.example`: `Frontend/README.md`, `Backend/README.md`, `AI Services/README.md`.

## Service contracts (current truth)

**Browser → Flask** (`/api/v1`, `Authorization: Bearer …`, errors `{error:{code,message,correlation_id,details}}`): auth (`register/login/refresh/logout/me`), users, chat (conversations/messages/SSE/feedback), documents (multipart upload, status polling), tickets (create/list/get/update/assign/resolve), approvals (list/get/approve/reject), admin (analytics/audit-logs/agent-metrics), `GET /health`, OpenAPI at `/api/v1/openapi.json` + Swagger UI `/api/docs`. Roles are **`EMPLOYEE / IT_ENGINEER / ADMIN`**; enums are uppercase (`OPEN`, `IN_PROGRESS`, `LOW`…); lists return `{items,total,page,per_page,pages}` and single objects are flat (no envelope) — the frontend translates this contract in `Frontend/src/services/backend-adapters.ts`.

**Flask → AI engine** (`X-AI-Service-Key`, `X-Correlation-ID`/`Idempotency-Key`): `POST /v1/chat`, `POST /v1/chat/stream` (SSE `token|done|error`), `POST /v1/documents/ingest`, `GET/DELETE /v1/documents/{id}`, `POST /v1/actions/execute`, `GET /health`. Flask passes only backend-derived context (`user_id`, `role`, `department`, `authorized_document_scopes`); the AI engine may *suggest* actions but approvals/execution decisions live in Flask (atomic claim, payload hash, no self-approval, revalidation), after which the mock IT tools execute.

**AI internals:** LangGraph nodes `validate → classify → (RAG retrieve → evaluate → respond | select_tool → approval_gate(interrupt) / execute_direct)`; hybrid retrieval (Chroma vectors + BM25, RRF) filtered by backend-authorized scopes *before* anything reaches the LLM; guardrails block prompt-injection patterns and redact secrets; unset `CHECKPOINT_DSN` ⇒ in-memory checkpointer (set it for PostgresSaver).

## Run it (4 terminals + infra)

Prereqs: Python 3.12+, Node 20+, PostgreSQL 16 + Redis 7 (or `Backend/docker-compose.yml` for those two + backend/worker).

```bash
# 0) Infra — e.g. via Docker only for pg/redis on alternate ports, or your own services
docker run -d --name itcopilot-pg -e POSTGRES_USER=itcopilot -e POSTGRES_PASSWORD=itcopilot -e POSTGRES_DB=itcopilot -p 5432:5432 postgres:16-alpine
docker run -d --name itcopilot-redis -p 6379:6379 redis:7-alpine

# 1) AI Engine  (defaults: mock LLM + hash embeddings = fully offline extractive RAG)
cp "AI Services/.env.example" "AI Services/.env"   # set AI_SERVICE_API_KEY (shared with Backend), optionally OPENROUTER_API_KEY
python3 -m venv "AI Services/.venv" && "AI Services/.venv/bin/pip" install -r "AI Services/requirements.txt"
"AI Services/.venv/bin/python" -m uvicorn app.main:app --app-dir "AI Services" --host 127.0.0.1 --port 8001   # GET /health

# 2) Backend
cp Backend/.env.example Backend/.env               # SECRET_KEY, JWT_SECRET_KEY, DATABASE_URL=postgresql+psycopg://…, REDIS_URL, AI_SERVICE_URL=http://localhost:8001, AI_SERVICE_API_KEY=<same>
Backend/venv/bin/pip install -r Backend/requirements.txt   # venv may already exist
Backend/venv/bin/python -m flask --app Backend/run.py db upgrade   # run from Backend/: venv/bin/python -m flask db upgrade
Backend/venv/bin/python -m flask create-admin --email admin@example.com --password 'ChangeMe123!' --name "IT Admin"
Backend/venv/bin/python Backend/run.py             # :5000, docs at /api/docs

# 3) Worker (required, else uploads stay PENDING — audit D-10)
Backend/venv/bin/celery -A wsgi:celery --app-dir Backend worker --loglevel=INFO   # from Backend/: venv/bin/celery -A wsgi:celery worker

# 4) Frontend — MOCK MODE by default (see warning above). Live mode currently fails audit contracts.
cp Frontend/.env.example Frontend/.env             # VITE_API_BASE_URL=http://localhost:5000/api/v1 ; VITE_USE_MOCK_API=true|false
npm --prefix Frontend install && npm --prefix Frontend run dev   # :3000
```

Notes: SQLite works for a quick backend spin-up (`DATABASE_URL=sqlite:///itcopilot.db`, `flask init-db`) but production config refuses non-PostgreSQL. There is **no root docker-compose and no Frontend Dockerfile**; `Backend/docker-compose.yml` runs postgres+redis+backend+celery and expects an external `ai-engine:8001` on a shared network (`AI_SERVICE_URL`). Set real `OPENROUTER_API_KEY`/`HUGGINGFACE_API_KEY` (and/or `EMBEDDING_PROVIDER=openai|openrouter|ollama`, `CHECKPOINT_DSN=…`) for non-extractive LLM answers — without keys the AI service still answers from retrieved chunks.

## Tests

```bash
npm --prefix Frontend run build && npm --prefix Frontend run test          # build + typecheck (tsc -b) + 29 vitest (mock-based)
python3 -m pytest Backend/tests -q                                          # 45: auth/RBAC/chat/SSE/docs/tickets/approvals/AI-client (SQLite + mock AI transport)
python3 -m pytest "AI Services/tests" -q                                    # 23: contract, RAG permissions, LangGraph routing/resume, tools, injection (mock LLM)
```

Passing suites prove each service against its *own* fakes — the audit's live Phase 1/2 runs (real PG/Redis/worker/AI) are the integration evidence; see the report §D/F for what is/isn't verified (real LLM, PG checkpointer, PDF/DOCX live, expired-JWT are BLOCKED/unverified).

## Environment variables (per service, see `.env.example` files)

- **Frontend:** `VITE_API_BASE_URL`, `VITE_USE_MOCK_API`, `VITE_SSE_ENABLED`, `VITE_PORT`, upload limits/types.
- **Backend:** `SECRET_KEY`, `JWT_SECRET_KEY`, `DATABASE_URL`, `REDIS_URL`, `CELERY_*`, `AI_SERVICE_URL`, `AI_SERVICE_API_KEY`, `CORS_ORIGINS`, `UPLOAD_FOLDER`, `MAX_UPLOAD_MB`, `ALLOWED_EXTENSIONS`, `CLAMAV_HOST/PORT`, `APPROVAL_TTL_HOURS`, token lifetimes, rate limits.
- **AI:** `AI_SERVICE_API_KEY` (must match Backend), `LLM_PROVIDER/MODEL/BASE_URL`, `OPENROUTER_API_KEY`, `HUGGINGFACE_API_KEY`/`HF_TOKEN`, `OPENAI_API_KEY`, `EMBEDDING_PROVIDER/MODEL`, `CHUNK_SIZE/OVERLAP`, `TOP_K…`, `CHROMA_DIR`, `CHECKPOINT_DSN`, `PORT`.

## Security model (summary)

Identity only from validated JWT (re-loaded from DB); RBAC at the service layer; resource ownership/scope checks (conversations, documents by department/classification/role, tickets); authorized document scopes enforced in retrieval so unauthorized chunks never reach the LLM; Argon2id, short-lived access tokens, DB refresh rotation + blocklist, rate limiting, CORS allow-list, upload type/size (+ optional ClamAV fail-closed), approval payload-hash + atomic claim + audit logging. Mock IT tools perform **no** real password resets/account changes.
