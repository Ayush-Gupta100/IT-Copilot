"""Flask CLI commands: create-admin, init-db (dev/sqlite convenience)."""
import click
from flask.cli import with_appcontext


def register_commands(app):
    @app.cli.command("create-admin")
    @click.option("--email", required=True)
    @click.option("--password", required=True)
    @click.option("--name", default="Administrator")
    @click.option("--department", default=None)
    @with_appcontext
    def create_admin(email, password, name, department):
        from app.core.security import hash_password
        from app.extensions import db
        from app.models.base import UserRole
        from app.models.user import User
        from app.repositories import user_repo

        existing = user_repo.by_email(email.strip().lower())
        if existing:
            existing.role = UserRole.ADMIN
            existing.is_active = True
            click.echo(f"Existing user {email} promoted to ADMIN")
        else:
            db.session.add(User(email=email.strip().lower(), password_hash=hash_password(password),
                                full_name=name, role=UserRole.ADMIN, department=department, is_active=True))
            click.echo(f"Admin {email} created")
        db.session.commit()

    @app.cli.command("init-db")
    @with_appcontext
    def init_db():
        from app.extensions import db
        db.create_all()
        click.echo("Tables created (development/SQLite convenience; use migrations in production)")
