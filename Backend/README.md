# IT-Copilot Backend

Enterprise Flask backend for the IT-Copilot Agentic RAG IT-support platform.
Modular monolith: this service owns authentication, authorization, users,
conversations/messages, document metadata, tickets, approvals, audit logs,
rate limiting, and AI-engine communication. **LLM reasoning and RAG live in
the separate AI engine** (LlamaIndex/LangGraph) — this backend never runs
inference, never touches ChromaDB, and never trusts AI authorization claims.

Frontend (React/TypeScript) talks only to this API at `/api/v1`. The AI
engine (`AI_SERVICE_URL`, default `http://localhost:8001` /
`http://ai-engine:8001` in Docker) is internal-only.

## Stack
Python 3.12+ · Flask 3.1 · SQLAlchemy 2.0 · PostgreSQL (JSONB) · Alembic/
Flask-Migrate · Pydantic v2 · Flask-JWT-Extended (Argon2id, refresh rotation,
blocklist) · Redis + Celery · Flask-Limiter · Gunicorn · Pytest · OpenAPI 3
(Swagger UI at `/api/docs`, spec at `/api/v1/openapi.json`)

## Quickstart (local venv — already created as `venv/`)
```bash
python3 -m venv venv
venv/bin/pip install -r requirements-dev.txt
cp .env.example .env   # set secrets; DATABASE_URL may be sqlite:///itcopilot.db for a quick spin-up
venv/bin/python -m flask db upgrade        # or: venv/bin/python -m flask init-db  (sqlite dev only)
venv/bin/python -m flask create-admin --email admin@example.com --password 'ChangeMe123!' --name "IT Admin"
venv/bin/python run.py                     # http://localhost:5000  ·  docs: /api/docs
```
PostgreSQL + Redis via Docker: `docker compose up postgres redis` then run
the app locally with `DATABASE_URL=postgresql+psycopg://...localhost:5432/...`,
or run the whole stack (`docker compose up --build`, needs `SECRET_KEY` and
`JWT_SECRET_KEY` in the environment). Production: `FLASK_ENV=production`
fails fast without strong secrets / a PostgreSQL URL.

## Tests
```bash
venv/bin/python -m pytest tests -q         # 45 tests: auth, RBAC, chat+SSE, tickets,
                                           # approvals, documents, AI-client contract, admin
```
Tests use SQLite + eager Celery + an `httpx.MockTransport` fake AI engine —
no external services required.

## AI engine contract (internal HTTP, correlation-id + idempotency key on every call)
| Direction | Endpoint | Notes |
|---|---|---|
| backend → AI | `POST /v1/chat` | `{user_id, role, department, conversation_id, query, history, authorized_document_scopes, correlation_id}` → `{content, suggested_action?, citations, model}` |
| backend → AI | `POST /v1/chat/stream` | SSE `data:` events `{type: token\|done\|error, ...}`; `[DONE]` supported |
| backend → AI | `POST /v1/documents/ingest` | multipart file + metadata → `{ai_document_id, status}` |
| backend → AI | `GET/DELETE /v1/documents/{id}` | status poll / delete notification |
| backend → AI | `POST /v1/actions/execute` | only after independent backend approval; `{action, arguments, requester_user_id, approver_user_id, approval_id}` |
| backend → AI | `GET /health` | health/metrics |

Suggested actions from chat become **PENDING approvals** — a human with
`approvals:approve` must approve (never the requester; payload hash-frozen
and re-verified; atomic claim prevents double execution) before
`/v1/actions/execute` is ever called.

## API summary (`/api/v1`, bearer JWT; errors: `{error:{code,message,correlation_id,details}}`)
- Auth: `POST /auth/register|login|refresh|logout`, `GET /auth/me`
  (login 5/min; access 15 min; refresh rotation + reuse rejection; logout blocklists)
- Users: `GET /users`, `GET|PATCH /users/{id}`, `PATCH /users/{id}/role` (admin; last-admin guard)
- Chat: `POST|GET /chat/conversations`, `GET|DELETE /chat/conversations/{id}`,
  `POST|GET .../messages`, `GET .../stream?query=` (SSE via fetch+header),
  `POST .../messages/{id}/feedback`
- Documents: `POST|GET /documents`, `GET|DELETE /documents/{id}`, `GET /documents/{id}/status`
  (type/size validation, unique stored names, ClamAV hook fail-closed when configured,
  Celery-coordinated ingestion, department/classification/role-scoped visibility)
- Tickets: `POST|GET /tickets`, `GET|PATCH /tickets/{id}`, `POST .../assign|resolve`
  (validated status machine, scoped visibility)
- Approvals: `GET /approvals`, `GET /approvals/{id}`, `POST .../approve|reject`
- Admin (ADMIN only): `GET /admin/analytics|audit-logs|agent-metrics`
- Ops: `GET /health`, `GET /api/v1/openapi.json`, Swagger UI `/api/docs`

## Security model
- Identity **only** from validated JWT, re-loaded from DB per request
  (fresh role/active status). `user_id`/`role` in request bodies are ignored
  for authorization; registration always creates `EMPLOYEE`.
- Permission matrix enforced at the **service layer** (`app/core/permissions.py`),
  resource-level checks (conversation/ticket/document ownership & scope).
- Argon2id hashing; short-lived access tokens; DB-backed refresh rotation and
  token blocklist; rate limiting (global + auth endpoints); CORS allow-list;
  security headers; secrets only via env; logs redact tokens/passwords and
  never contain message/document content. Header-only auth ⇒ no cookie/CSRF surface.
- No DB transaction is held open during AI calls: user message commits first,
  assistant message persists after generation (partial content kept on disconnect).

## Layout
```
app/
  api/v1/{auth,users,chat,documents,tickets,approvals,admin}/  Blueprints (thin HTTP layer)
  core/        security (Argon2/JWT), permissions (RBAC), exceptions, logging, middleware
  models/      User, Conversation, Message, Document(+Permission), Ticket,
               Approval, ActionLog, AuditLog, Feedback, RefreshToken, TokenBlocklist
  schemas/     Pydantic request/response contracts
  repositories/ data access (services own authorization)
  services/    auth, users, chat, documents, tickets, approvals, admin, audit
  integrations/ai_engine/   pooled httpx client: timeouts, bounded retries,
                            correlation IDs, streaming, contract schemas
  tasks/       Celery: document ingestion, token cleanup/approval expiry, email
  config.py  extensions.py  cli.py (create-admin)  openapi.py
migrations/    Alembic initial schema (upgrade/downgrade verified)
tests/         pytest suite (mock AI transport)
Dockerfile  docker-compose.yml  .env.example  wsgi.py (gunicorn)  run.py (dev)
```

## Background jobs
Celery + Redis: document-ingestion coordination (idempotent, retries),
approval-expiry & token-cleanup beats, SMTP email notifications
(`SMTP_URL`; skipped-and-logged when unset). Short HTTP requests never use jobs.

## Configuration
See `.env.example`. Key vars: `SECRET_KEY`, `JWT_SECRET_KEY`, `DATABASE_URL`,
`REDIS_URL`, `AI_SERVICE_URL`, `AI_SERVICE_API_KEY`, `CORS_ORIGINS`,
`UPLOAD_FOLDER`, `MAX_UPLOAD_MB`, `ALLOWED_EXTENSIONS`, `CLAMAV_HOST/PORT`,
`APPROVAL_TTL_HOURS`, `ACCESS_TOKEN_MINUTES`, `REFRESH_TOKEN_DAYS`.
