"""Internal FastAPI service. Two surfaces, one implementation:
- Backend contract (used by the Flask AIServiceClient): /health, /v1/chat,
  /v1/chat/stream, /v1/documents/ingest|{id}/status (GET/DELETE), /v1/actions/execute
- Spec internal API: /internal/v1/agent/run|resume|cancel, /internal/v1/ingestion/process|{id}/status, /internal/v1/health
Auth: X-AI-Service-Key must match AI_SERVICE_API_KEY when configured (never expose publicly).
"""
import json
import logging
import queue
import threading
import time
import uuid

from fastapi import Depends, FastAPI, File, Form, Header, HTTPException, UploadFile
from fastapi.responses import StreamingResponse

from app.agent import AgentRunner
from app.config import Settings
from app.evaluation import run_local_evaluation
from app.llm import LLMClient
from app.rag import KnowledgeBase
from app.schemas import ActionExecuteRequest, AgentRunRequest, ChatRequest
from app.tools import execute_approved_action

logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s %(message)s")
logger = logging.getLogger("ai_service")
VERSION = "1.0.0"
HEARTBEAT_INTERVAL_SECONDS = 10.0


def create_app(settings: Settings | None = None) -> FastAPI:
    settings = settings or Settings()
    kb = KnowledgeBase(settings)
    llm = LLMClient(settings)
    runner = AgentRunner(kb, llm, settings)
    app = FastAPI(title="IT-Copilot AI Service", version=VERSION)
    app.state.settings, app.state.kb, app.state.llm, app.state.runner = settings, kb, llm, runner

    def require_key(x_ai_service_key: str | None = Header(default=None)):
        if settings.ai_service_api_key and x_ai_service_key != settings.ai_service_api_key:
            raise HTTPException(status_code=401, detail="invalid or missing X-AI-Service-Key")

    @app.middleware("http")
    async def log_requests(request, call_next):
        start = time.time()
        resp = await call_next(request)
        logger.info("request_id=%s method=%s path=%s status=%s latency_ms=%d",
                    request.headers.get("x-correlation-id", "-"), request.method,
                    request.url.path, resp.status_code, int((time.time() - start) * 1000))
        return resp

    auth = [Depends(require_key)]

    def health_payload() -> dict:
        return {"status": "ok", "version": VERSION, "model": llm.model_name,
                "embedding_provider": settings.embedding_provider,
                "documents": len(kb.all_document_ids())}

    @app.get("/health")
    def health():
        return health_payload()

    @app.get("/internal/v1/health")
    def internal_health():
        return health_payload()

    # -- chat (Backend contract) ---------------------------------------------
    def run_chat(req: ChatRequest) -> dict:
        return runner.run(req.model_dump())

    @app.post("/v1/chat", dependencies=auth)
    def chat(req: ChatRequest):
        result = run_chat(req)
        return {"content": result["content"], "suggested_action": result["suggested_action"],
                "citations": result["citations"], "model": result["model"],
                "intent": result["intent"], "agent_status": result["agent_status"],
                "requires_approval": result["requires_approval"], "confidence_score": None,
                "thread_id": result["thread_id"]}

    @app.post("/v1/chat/stream", dependencies=auth)
    def chat_stream(req: ChatRequest):
        # Generation can take minutes on slow/free-tier LLMs and only
        # produces text at the end. Run it in a producer thread and emit
        # heartbeat events meanwhile so the backend/browser read timeouts
        # never trip on silence (previously: dead stream, nothing persisted).
        results: queue.Queue = queue.Queue(maxsize=1)

        def produce():
            try:
                results.put(("ok", run_chat(req)))
            except Exception as exc:  # surfaced as an SSE error event below
                results.put(("error", exc))

        threading.Thread(target=produce, daemon=True).start()

        def events():
            while True:
                try:
                    kind, payload = results.get(timeout=HEARTBEAT_INTERVAL_SECONDS)
                    break
                except queue.Empty:
                    yield f"data: {json.dumps({'type': 'heartbeat'})}\n\n"
            if kind == "error":
                logger.warning("chat stream generation failed (%s: %s)",
                               type(payload).__name__, payload)
                yield f"data: {json.dumps({'type': 'error', 'error': type(payload).__name__})}\n\n"
                yield "data: [DONE]\n\n"
                return
            result = payload
            for word in result["content"].split(" "):
                if word:
                    yield f"data: {json.dumps({'type': 'token', 'content': word + ' '})}\n\n"
            yield ("data: " + json.dumps({"type": "done", "suggested_action": result["suggested_action"],
                                          "citations": result["citations"], "model": result["model"],
                                          "intent": result["intent"], "agent_status": result["agent_status"]}) + "\n\n")
            yield "data: [DONE]\n\n"

        return StreamingResponse(events(), media_type="text/event-stream")

    # -- documents (Backend contract) -----------------------------------------
    async def ingest(upload: UploadFile, document_id: str, metadata_raw: str) -> dict:
        try:
            metadata = json.loads(metadata_raw) if metadata_raw else {}
        except json.JSONDecodeError:
            metadata = {}
        data = await upload.read()
        if len(data) > 20 * 1024 * 1024:
            raise HTTPException(status_code=413, detail="file too large")
        try:
            result = kb.ingest(document_id or None, upload.filename or "document", data, metadata)
        except ValueError as exc:
            raise HTTPException(status_code=422, detail=str(exc)) from exc
        return {"ai_document_id": result["ai_document_id"], "status": result["status"]}

    @app.post("/v1/documents/ingest", dependencies=auth)
    async def ingest_document(file: UploadFile = File(...), document_id: str = Form(""),
                              metadata: str = Form("{}")):
        return await ingest(file, document_id, metadata)

    @app.post("/internal/v1/ingestion/process", dependencies=auth)
    async def ingest_internal(file: UploadFile = File(...), document_id: str = Form(""),
                              metadata: str = Form("{}")):
        return await ingest(file, document_id, metadata)

    @app.get("/v1/documents/{ai_document_id}/status", dependencies=auth)
    def doc_status(ai_document_id: str):
        return kb.status(ai_document_id)

    @app.get("/internal/v1/ingestion/{ai_document_id}/status", dependencies=auth)
    def doc_status_internal(ai_document_id: str):
        return kb.status(ai_document_id)

    @app.delete("/v1/documents/{ai_document_id}", dependencies=auth)
    def delete_doc(ai_document_id: str):
        kb.delete(ai_document_id)
        return {"deleted": True, "ai_document_id": ai_document_id}

    # -- approved action execution (Backend calls after admin approval) -------
    @app.post("/v1/actions/execute", dependencies=auth)
    def execute_action(req: ActionExecuteRequest):
        return execute_approved_action(req)

    # -- spec internal agent API -----------------------------------------------
    @app.post("/internal/v1/agent/run", dependencies=auth)
    def agent_run(req: AgentRunRequest):
        payload = req.model_dump()
        payload["query"] = req.query or ""
        result = runner.run(payload)
        return {"conversation_id": req.conversation_id or result["thread_id"], "message_id": str(uuid.uuid4()),
                "answer": result["content"], "intent": result["intent"], "citations": result["citations"],
                "agent_status": result["agent_status"], "requires_approval": result["requires_approval"],
                "approval_id": None, "tool_execution": result["tool_execution"], "confidence_score": None,
                "suggested_action": result["suggested_action"], "thread_id": result["thread_id"]}

    @app.post("/internal/v1/agent/resume", dependencies=auth)
    def agent_resume(body: dict):
        thread_id = body.get("thread_id") or body.get("conversation_id") or ""
        if not thread_id:
            raise HTTPException(status_code=422, detail="thread_id required")
        result = runner.resume(thread_id, bool(body.get("approved", True)))
        return {"answer": result["content"], "agent_status": result["agent_status"],
                "tool_execution": result["tool_execution"], "intent": result["intent"]}

    @app.post("/internal/v1/agent/cancel", dependencies=auth)
    def agent_cancel(body: dict):
        runner.cancel(body.get("thread_id") or body.get("conversation_id") or "")
        return {"cancelled": True}

    @app.post("/internal/v1/evaluation/run", dependencies=auth)
    def evaluation_run():
        return run_local_evaluation(kb)

    return app


app = create_app()
