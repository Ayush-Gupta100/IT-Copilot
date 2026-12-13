"""OpenAPI 3 spec served at /api/v1/openapi.json and rendered at /api/docs."""

SECURITY = [{"bearerAuth": []}]


def _responses(ok="200", desc="Success"):
    return {ok: {"description": desc},
            "401": {"description": "Unauthorized"}, "403": {"description": "Forbidden"},
            "404": {"description": "Not found"}, "422": {"description": "Validation error"},
            "429": {"description": "Rate limited"}, "502": {"description": "AI service error"}}


def _op(summary, **kw):
    op = {"summary": summary, "responses": _responses(kw.pop("status", "200"))}
    op.update(kw)
    return op


def _body(schema_name):
    return {"required": True, "content": {"application/json": {"schema": {"$ref": f"#/components/schemas/{schema_name}"}}}}


def _id(name):
    return [{"name": name, "in": "path", "required": True, "schema": {"type": "string", "format": "uuid"}}]


def _page_params():
    return [{"name": "page", "in": "query", "schema": {"type": "integer", "default": 1}},
            {"name": "per_page", "in": "query", "schema": {"type": "integer", "default": 20}}]


def build_openapi():
    p = {}
    p["/api/v1/auth/register"] = {"post": _op("Register (always EMPLOYEE)", requestBody=_body("RegisterRequest"), status="201")}
    p["/api/v1/auth/login"] = {"post": _op("Login (rate limited)", requestBody=_body("LoginRequest"))}
    p["/api/v1/auth/refresh"] = {"post": _op("Rotate refresh token", requestBody=_body("RefreshRequest"))}
    p["/api/v1/auth/logout"] = {"post": _op("Logout (revokes tokens)", security=SECURITY, requestBody=_body("LogoutRequest"))}
    p["/api/v1/auth/me"] = {"get": _op("Current user", security=SECURITY)}
    p["/api/v1/users"] = {"get": _op("List users (ADMIN/IT_ENGINEER)", security=SECURITY, parameters=_page_params())}
    p["/api/v1/users/{id}"] = {
        "get": _op("Get user", security=SECURITY, parameters=_id("id")),
        "patch": _op("Update user (self or ADMIN)", security=SECURITY, parameters=_id("id"), requestBody=_body("UserUpdateRequest"))}
    p["/api/v1/users/{id}/role"] = {"patch": _op("Change role (ADMIN)", security=SECURITY, parameters=_id("id"), requestBody=_body("RoleUpdateRequest"))}
    p["/api/v1/chat/conversations"] = {
        "post": _op("Create conversation", security=SECURITY, requestBody=_body("ConversationCreateRequest"), status="201"),
        "get": _op("List conversations", security=SECURITY, parameters=_page_params())}
    p["/api/v1/chat/conversations/{id}"] = {
        "get": _op("Get conversation (owner/ADMIN)", security=SECURITY, parameters=_id("id")),
        "delete": _op("Delete own conversation", security=SECURITY, parameters=_id("id"))}
    p["/api/v1/chat/conversations/{id}/messages"] = {
        "post": _op("Send message (calls AI engine, persists both sides)", security=SECURITY, parameters=_id("id"), requestBody=_body("MessageCreateRequest"), status="201"),
        "get": _op("List messages", security=SECURITY, parameters=_id("id") + _page_params())}
    p["/api/v1/chat/conversations/{id}/stream"] = {"get": _op(
        "SSE stream (?query=..., fetch with Authorization header)", security=SECURITY,
        parameters=_id("id") + [{"name": "query", "in": "query", "required": True, "schema": {"type": "string"}}])}
    p["/api/v1/chat/conversations/{id}/messages/{message_id}/feedback"] = {"post": _op(
        "Create/upsert feedback", security=SECURITY, parameters=_id("id") + _id("message_id"),
        requestBody=_body("FeedbackCreateRequest"), status="201")}
    p["/api/v1/documents"] = {
        "post": _op("Upload document (multipart)", security=SECURITY, status="201",
                    requestBody={"required": True, "content": {"multipart/form-data": {"schema": {
                        "type": "object", "properties": {
                            "file": {"type": "string", "format": "binary"},
                            "department": {"type": "string"}, "classification": {"type": "string"},
                            "permission_roles": {"type": "string", "description": "comma-separated roles"}}}}}}),
        "get": _op("List authorized documents", security=SECURITY, parameters=_page_params())}
    p["/api/v1/documents/{id}"] = {
        "get": _op("Get document", security=SECURITY, parameters=_id("id")),
        "delete": _op("Delete document (uploader/ADMIN)", security=SECURITY, parameters=_id("id"))}
    p["/api/v1/documents/{id}/status"] = {"get": _op("Processing status", security=SECURITY, parameters=_id("id"))}
    p["/api/v1/tickets"] = {
        "post": _op("Create ticket", security=SECURITY, requestBody=_body("TicketCreateRequest"), status="201"),
        "get": _op("List tickets (scoped)", security=SECURITY, parameters=_page_params())}
    p["/api/v1/tickets/{id}"] = {
        "get": _op("Get ticket", security=SECURITY, parameters=_id("id")),
        "patch": _op("Update ticket", security=SECURITY, parameters=_id("id"), requestBody=_body("TicketUpdateRequest"))}
    p["/api/v1/tickets/{id}/assign"] = {"post": _op("Assign ticket", security=SECURITY, parameters=_id("id"), requestBody=_body("TicketAssignRequest"))}
    p["/api/v1/tickets/{id}/resolve"] = {"post": _op("Resolve ticket", security=SECURITY, parameters=_id("id"), requestBody=_body("TicketResolveRequest"))}
    p["/api/v1/approvals"] = {"get": _op("List approvals (scoped)", security=SECURITY, parameters=_page_params())}
    p["/api/v1/approvals/{id}"] = {"get": _op("Get approval", security=SECURITY, parameters=_id("id"))}
    p["/api/v1/approvals/{id}/approve"] = {"post": _op("Approve + execute (not own request)", security=SECURITY, parameters=_id("id"))}
    p["/api/v1/approvals/{id}/reject"] = {"post": _op("Reject approval", security=SECURITY, parameters=_id("id"), requestBody=_body("ApprovalDecisionRequest"))}
    p["/api/v1/admin/analytics"] = {"get": _op("Analytics (ADMIN)", security=SECURITY)}
    p["/api/v1/admin/audit-logs"] = {"get": _op("Audit logs (ADMIN)", security=SECURITY, parameters=_page_params())}
    p["/api/v1/admin/agent-metrics"] = {"get": _op("Agent/action metrics (ADMIN)", security=SECURITY)}
    p["/health"] = {"get": _op("Liveness/readiness")}
    return {
        "openapi": "3.0.3",
        "info": {"title": "IT-Copilot Backend API", "version": "1.0.0",
                 "description": "Flask backend: auth, chat (via AI engine), documents, tickets, approvals, admin. "
                                "Identity always derives from the bearer JWT; roles in bodies are never trusted."},
        "paths": p,
        "components": {
            "securitySchemes": {"bearerAuth": {"type": "http", "scheme": "bearer", "bearerFormat": "JWT"}},
            "schemas": {
                "RegisterRequest": {"type": "object", "required": ["email", "password", "full_name"],
                                    "properties": {"email": {"type": "string"}, "password": {"type": "string", "minLength": 10},
                                                   "full_name": {"type": "string"}, "department": {"type": "string"}}},
                "LoginRequest": {"type": "object", "required": ["email", "password"],
                                 "properties": {"email": {"type": "string"}, "password": {"type": "string"}}},
                "RefreshRequest": {"type": "object", "required": ["refresh_token"],
                                   "properties": {"refresh_token": {"type": "string"}}},
                "LogoutRequest": {"type": "object", "properties": {"refresh_token": {"type": "string"}}},
                "UserUpdateRequest": {"type": "object", "properties": {"full_name": {"type": "string"},
                                                                      "department": {"type": "string"}, "is_active": {"type": "boolean"}}},
                "RoleUpdateRequest": {"type": "object", "required": ["role"],
                                      "properties": {"role": {"type": "string", "enum": ["EMPLOYEE", "IT_ENGINEER", "ADMIN"]}}},
                "ConversationCreateRequest": {"type": "object", "properties": {"title": {"type": "string"}}},
                "MessageCreateRequest": {"type": "object", "required": ["content"],
                                         "properties": {"content": {"type": "string", "maxLength": 8000}}},
                "FeedbackCreateRequest": {"type": "object", "required": ["rating"],
                                          "properties": {"rating": {"type": "integer", "minimum": 1, "maximum": 5},
                                                         "comment": {"type": "string"}}},
                "TicketCreateRequest": {"type": "object", "required": ["title", "description"],
                                        "properties": {"title": {"type": "string"}, "description": {"type": "string"},
                                                       "priority": {"type": "string", "enum": ["LOW", "MEDIUM", "HIGH", "CRITICAL"]}}},
                "TicketUpdateRequest": {"type": "object", "properties": {"title": {"type": "string"}, "description": {"type": "string"},
                                                                         "priority": {"type": "string"}, "status": {"type": "string"}}},
                "TicketAssignRequest": {"type": "object", "required": ["assigned_to"],
                                        "properties": {"assigned_to": {"type": "string", "format": "uuid"}}},
                "TicketResolveRequest": {"type": "object", "properties": {"resolution_note": {"type": "string"}}},
                "ApprovalDecisionRequest": {"type": "object", "properties": {"reason": {"type": "string"}}},
            },
        },
    }
