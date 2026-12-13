"""Application configuration. Secrets come from environment variables only."""
import os
from datetime import timedelta


def _bool(name, default=False):
    return os.getenv(name, str(default)).strip().lower() in {"1", "true", "yes", "on"}


class BaseConfig:
    SECRET_KEY = os.getenv("SECRET_KEY", "dev-only-change-me")
    JWT_SECRET_KEY = os.getenv("JWT_SECRET_KEY", os.getenv("SECRET_KEY", "dev-only-jwt-change-me"))
    SQLALCHEMY_DATABASE_URI = os.getenv("DATABASE_URL", "sqlite:///itcopilot.db")
    SQLALCHEMY_TRACK_MODIFICATIONS = False
    SQLALCHEMY_ENGINE_OPTIONS = {"pool_pre_ping": True}

    ACCESS_TOKEN_MINUTES = int(os.getenv("ACCESS_TOKEN_MINUTES", "15"))
    REFRESH_TOKEN_DAYS = int(os.getenv("REFRESH_TOKEN_DAYS", "7"))
    JWT_ACCESS_TOKEN_EXPIRES = timedelta(minutes=ACCESS_TOKEN_MINUTES)
    JWT_REFRESH_TOKEN_EXPIRES = timedelta(days=REFRESH_TOKEN_DAYS)
    JWT_TOKEN_LOCATION = ["headers"]  # header-only auth: no cookies => no CSRF surface
    JWT_BLACKLIST_ENABLED = True
    JWT_BLACKLIST_TOKEN_CHECKS = ["access", "refresh"]

    REDIS_URL = os.getenv("REDIS_URL", "redis://localhost:6379/0")
    CELERY_BROKER_URL = os.getenv("CELERY_BROKER_URL", REDIS_URL)
    CELERY_RESULT_BACKEND = os.getenv("CELERY_RESULT_BACKEND", "redis://localhost:6379/1")
    CELERY_TASK_ALWAYS_EAGER = _bool("CELERY_TASK_ALWAYS_EAGER", False)

    AI_SERVICE_URL = os.getenv("AI_SERVICE_URL", "http://localhost:8001").rstrip("/")
    AI_SERVICE_API_KEY = os.getenv("AI_SERVICE_API_KEY", "")
    AI_TIMEOUT_SECONDS = float(os.getenv("AI_TIMEOUT_SECONDS", "60"))
    AI_STREAM_TIMEOUT_SECONDS = float(os.getenv("AI_STREAM_TIMEOUT_SECONDS", "300"))
    AI_MAX_RETRIES = int(os.getenv("AI_MAX_RETRIES", "2"))

    CORS_ORIGINS = [o.strip() for o in os.getenv("CORS_ORIGINS", "http://localhost:5173,http://localhost:3000").split(",") if o.strip()]
    UPLOAD_FOLDER = os.getenv("UPLOAD_FOLDER", "./uploads")
    MAX_CONTENT_LENGTH = int(os.getenv("MAX_UPLOAD_MB", "20")) * 1024 * 1024
    ALLOWED_EXTENSIONS = {e.strip().lower() for e in os.getenv("ALLOWED_EXTENSIONS", "pdf,txt,md,docx").split(",") if e.strip()}
    APPROVAL_TTL_HOURS = int(os.getenv("APPROVAL_TTL_HOURS", "24"))
    CLAMAV_HOST = os.getenv("CLAMAV_HOST", "")
    CLAMAV_PORT = int(os.getenv("CLAMAV_PORT", "3310"))
    TRUST_PROXY_HEADERS = _bool("TRUST_PROXY_HEADERS", False)
    LOG_LEVEL = os.getenv("LOG_LEVEL", "INFO")
    RATE_LIMIT_DEFAULT = os.getenv("RATE_LIMIT_DEFAULT", "100 per minute")
    LOGIN_RATE_LIMIT = os.getenv("LOGIN_RATE_LIMIT", "5 per minute")
    PROPAGATE_EXCEPTIONS = False


class DevelopmentConfig(BaseConfig):
    DEBUG = True


class ProductionConfig(BaseConfig):
    DEBUG = False


def validate_production_config(cfg):
    """Fail fast on weak/missing secrets in production (called by create_app)."""
    assert os.getenv("SECRET_KEY"), "SECRET_KEY env var is required in production"
    assert os.getenv("JWT_SECRET_KEY"), "JWT_SECRET_KEY env var is required in production"
    assert os.getenv("DATABASE_URL", "").startswith("postgresql"), "DATABASE_URL must be PostgreSQL in production"
    assert cfg["SECRET_KEY"] not in {"dev-only-change-me", ""}, "SECRET_KEY is too weak"
    assert cfg["JWT_SECRET_KEY"] not in {"dev-only-jwt-change-me", ""}, "JWT_SECRET_KEY is too weak"


class TestConfig(BaseConfig):
    TESTING = True
    DEBUG = False
    SQLALCHEMY_DATABASE_URI = "sqlite://"
    SQLALCHEMY_ENGINE_OPTIONS = {
        "poolclass": __import__("sqlalchemy").StaticPool,
        "connect_args": {"check_same_thread": False},
    }
    CELERY_TASK_ALWAYS_EAGER = True
    CELERY_TASK_EAGER_PROPAGATES = True
    CELERY_RESULT_BACKEND = "cache+memory://"
    RATELIMIT_ENABLED = True  # exercised in auth tests, storage is memory in tests
    AI_SERVICE_URL = "http://ai-engine.test:8001"
    UPLOAD_FOLDER = "./uploads-test"
    ACCESS_TOKEN_MINUTES = 15
    REFRESH_TOKEN_DAYS = 7


CONFIG_MAP = {"development": DevelopmentConfig, "production": ProductionConfig, "testing": TestConfig, "test": TestConfig}


def get_config(name=None):
    env = name or os.getenv("FLASK_ENV", "development")
    return CONFIG_MAP.get(env.lower(), DevelopmentConfig)
