"""API v1 blueprint registration."""
from app.api.v1.admin.routes import bp as admin_bp
from app.api.v1.approvals.routes import bp as approvals_bp
from app.api.v1.auth.routes import bp as auth_bp
from app.api.v1.chat.routes import bp as chat_bp
from app.api.v1.documents.routes import bp as documents_bp
from app.api.v1.tickets.routes import bp as tickets_bp
from app.api.v1.users.routes import bp as users_bp


def register_v1(app):
    for bp in (auth_bp, users_bp, chat_bp, documents_bp, tickets_bp, approvals_bp, admin_bp):
        app.register_blueprint(bp)
