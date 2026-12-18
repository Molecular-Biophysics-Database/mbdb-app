"""Roles used by common/workflows and the test users that hold them.

Used by scripts/setup_roles.py, by the fixtures of ``services setup`` (``setup_deployment``) and in local
development on every app start (``finalize_app``), so each registered method has its reviewer role, and
where test users are wanted its ``mbdb_reviewer_<method>`` user.
"""

import logging
import os
from datetime import datetime, timezone

from flask_security.utils import hash_password
from invenio_access.models import ActionRoles
from invenio_accounts.proxies import current_datastore
from invenio_db import db
from invenio_oauth2server.models import Token
from invenio_search import current_search_client
from invenio_search.utils import build_alias_name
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
    user = current_datastore.get_user_by_email(email)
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


def setup_test_users(password_hash, roles, tokens=True):
    # depositors without roles: pi e.g. as the PI of a test community, user and user2 as its members
    users = [setup_test_user(name, password_hash) for name in ("user", "user2", "pi")]
    users += [setup_test_user(role.name, password_hash, role) for role in roles]
    if tokens:
        write_tokens(users)


def allow_administration(role):
    # aip-access: the RO-Crate archive of records (oarepo_formats rocrate-aip export)
    for action in ("administration-access", "administration-moderation", "aip-access"):
        if not ActionRoles.query.filter_by(action=action, role_id=role.id).first():
            db.session.add(ActionRoles(action=action, role=role))
            log.warning("allowed %s to %s", action, role.name)
    db.session.commit()


def setup_server_test_users(password, roles):
    """Test deployment: the test users, and as in rdm-12 the administration pages for its administrators."""
    setup_test_users(hash_password(password), roles, tokens=False)
    allow_administration(next(r for r in roles if r.name == "administrator"))


def setup_deployment():
    """The roles everywhere, production too, and the test users of the test deployment (USERS_PASSWORD).

    Run by ``invenio rdm-records fixtures`` (the last step of ``invenio-cli services setup``, after the
    indices exist), not on app start: ``./run.sh install`` starts the app in build containers that have
    no database or search.
    """
    roles = list(setup_roles())
    if password := os.environ.get("USERS_PASSWORD"):
        setup_server_test_users(password, roles)


def finalize_app(app):
    """Local development (FLASK_DEBUG) only: on every app start the missing roles, and the test users
    with the password of mbdb_user@email.cz once scripts/setup_roles.py test-users created that user.
    """
    if os.environ.get("FLASK_DEBUG") not in ("1", "true", "True"):
        return
    with app.app_context():
        try:
            # services setup creates the tables before the indices: users and roles created before
            # their index exists would never be indexed (and get no notifications)
            if not current_search_client.indices.exists(index=build_alias_name("users")):
                return
            roles = list(setup_roles())
            template = current_datastore.get_user_by_email(test_user_email("user"))
            if template is not None:
                setup_test_users(template.password, roles)
        except Exception:
            # e.g. no tables yet (fresh install), or the ui, api and celery apps racing on the same user
            db.session.rollback()
            log.warning("could not set up the roles and test users", exc_info=True)
