FROM python:3.12-slim AS base
ENV PYTHONUNBUFFERED=1 PIP_NO_CACHE_DIR=1 FLASK_ENV=production
WORKDIR /app
RUN apt-get update && apt-get install -y --no-install-recommends curl libpq5 && rm -rf /var/lib/apt/lists/*
COPY requirements.txt requirements-dev.txt ./
RUN pip install --no-cache-dir gunicorn -r requirements.txt
COPY app ./app
COPY migrations ./migrations
COPY run.py wsgi.py ./
RUN adduser --disabled-password --gecos "" appuser && mkdir -p /data/uploads && chown -R appuser:appuser /data /app
USER appuser
EXPOSE 5000
HEALTHCHECK --interval=30s --timeout=5s --retries=3 CMD curl -fs http://localhost:5000/health || exit 1
CMD ["sh", "-c", "flask db upgrade && exec gunicorn --bind 0.0.0.0:5000 --workers ${WEB_CONCURRENCY:-4} --threads 2 --timeout 120 wsgi:app"]
