"""Roles used by common/workflows and the local test users that hold them.

Used by scripts/setup_roles.py and, in local development, on every app start (``finalize_app``)
so each registered method always has its reviewer role and ``mbdb_reviewer_<method>`` user.
"""

import logging
import os
from datetime import datetime, timezone

from invenio_accounts.proxies import current_datastore
from invenio_db import db
from invenio_oauth2server.models import Token
from oarepo_runtime import current_runtime

from .generators import reviewer_role

log = logging.getLogger(__name__)

DOMAIN = "email.cz"
TOKENS_FILE = os.path.expanduser("~/Desktop/mbdb_localdev_tokens.txt")


def test_user_email(name):
    return f"mbdb_{name}@{DOMAIN}"


def setup_roles():
    names = [reviewer_role(model) for model in current_runtime.rdm_models]
    for name in names + ["editor", "administrator"]:
        role = current_datastore.find_role(name)
        if role is None:
            role = current_datastore.create_role(id=name, name=name)
            current_datastore.commit()  # each on its own, see setup_test_user
            log.warning("created role %s", name)
        yield role


def setup_test_user(name, password_hash, role=None):
    email = test_user_email(name)
    user = current_datastore.get_user(email)
    if user is None:
        user = current_datastore.create_user(
            email=email,
            password=password_hash,
            active=True,
            confirmed_at=datetime.now(timezone.utc),
            user_profile={"full_name": name.replace("_", " ").title()},
            # otherwise the others see an anonymous user in requests
            preferences={"visibility": "public"},
        )
        log.warning("created user %s", email)
    if role is not None and role not in user.roles:
        current_datastore.add_role_to_user(user, role)
        log.warning("added %s to %s", email, role.name)
    # commit each user: Invenio indexes only those not flushed before the commit, and
    # users missing from the index get no notifications
    current_datastore.commit()
    return user


def create_token(user):
    """Personal REST token, only once: the secret is readable just at creation."""
    name = f"resttest-{user.email.split('@')[0]}"
    if Token.query.join(Token.client).filter_by(name=name, user_id=user.id).first():
        return None
    token = Token.create_personal(name, user.id)
    db.session.commit()
    return f"User: {user.email}\nexport REPOTOKEN=\"{token.access_token}\"\n"


def write_tokens(users):
    tokens = [t for t in map(create_token, users) if t]
    if tokens:
        os.makedirs(os.path.dirname(TOKENS_FILE), exist_ok=True)
        # append: tokens of users created on earlier runs stay valid
        with os.fdopen(os.open(TOKENS_FILE, os.O_WRONLY | os.O_CREAT | os.O_APPEND, 0o600), "a") as f:
            f.write(f"# generated {datetime.now():%Y-%m-%d %H:%M}\n" + "\n".join(tokens) + "\n")
        log.warning("wrote %d tokens to %s", len(tokens), TOKENS_FILE)


def setup_test_users(password_hash, roles):
    # depositors without roles: pi e.g. as the PI of a test community, user and user2 as its members
    users = [setup_test_user(name, password_hash) for name in ("user", "user2", "pi")]
    users += [setup_test_user(role.name, password_hash, role) for role in roles]
    write_tokens(users)


def finalize_app(app):
    """Local development: every method gets its reviewer role and test user on app start.

    The new users get the password of mbdb_user@email.cz; nothing happens until
    scripts/setup_roles.py test-users created that user.
    """
    if os.environ.get("FLASK_DEBUG") not in ("1", "true", "True"):
        return
    with app.app_context():
        try:
            template = current_datastore.get_user(test_user_email("user"))
            if template is None:
                return
            setup_test_users(template.password, list(setup_roles()))
        except Exception:
            # e.g. no tables yet (fresh install), or the ui, api and celery apps racing on the same user
            db.session.rollback()
            log.warning("could not set up the test users", exc_info=True)
