from app import create_app

app = create_app()
celery = app.extensions["celery"]  # for: celery -A wsgi:celery worker
