"""Create the roles used by common/workflows, safe to run repeatedly:

    invenio shell scripts/setup_roles.py                 # production: roles only
    invenio shell scripts/setup_roles.py test-users    # dev/stage: also a user for each role

Reviewer roles follow the registered models, rerun after adding a model.
In production assign people with `invenio roles add <email> <role>`.
The test users' password is asked for, or taken from USERS_PASSWORD.
test-users also writes a REST token for each new test user to ~/Desktop/mbdb_localdev_tokens.txt.
"""

import getpass
import os
import sys
from datetime import datetime, timezone

from flask_security.utils import hash_password
from invenio_access.models import ActionRoles
from invenio_accounts.proxies import current_datastore
from invenio_db import db
from invenio_oauth2server.models import Token
from oarepo_runtime import current_runtime

from common.workflows.generators import reviewer_role

DOMAIN = "email.cz"
TOKENS_FILE = os.path.expanduser("~/Desktop/mbdb_localdev_tokens.txt")


def setup_roles():
    names = [reviewer_role(model) for model in current_runtime.rdm_models]
    for name in names + ["editor", "administrator"]:
        role = current_datastore.find_role(name)
        if role is None:
            role = current_datastore.create_role(id=name, name=name)
            current_datastore.commit()  # each on its own, see setup_test_user
            print(f"created role {name}")
        yield role


def setup_test_user(name, password, role=None):
    email = f"mbdb_{name}@{DOMAIN}"
    user = current_datastore.get_user(email)
    if user is None:
        user = current_datastore.create_user(
            email=email,
            password=hash_password(password),
            active=True,
            confirmed_at=datetime.now(timezone.utc),
            user_profile={"full_name": name.replace("_", " ").title()},
            # otherwise the others see an anonymous user in requests
            preferences={"visibility": "public"},
        )
        print(f"created user {email}")
    if role is not None and role not in user.roles:
        current_datastore.add_role_to_user(user, role)
        print(f"added {email} to {role.name}")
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


def allow_administration(role):
    for action in ("administration-access", "administration-moderation"):
        if not ActionRoles.query.filter_by(action=action, role_id=role.id).first():
            db.session.add(ActionRoles(action=action, role=role))
            print(f"allowed {action} to {role.name}")


def ask_password():
    password = getpass.getpass("Password for the test users: ")
    if not password or password != getpass.getpass("Confirm password: "):
        sys.exit("Passwords are empty or do not match.")
    return password


if __name__ == "__main__":
    test_users = "test-users" in sys.argv[1:]
    password = (os.environ.get("USERS_PASSWORD") or ask_password()) if test_users else None
    roles = list(setup_roles())
    if test_users:
        users = [setup_test_user("user", password)]
        users += [setup_test_user(role.name, password, role) for role in roles]
        tokens = [t for t in map(create_token, users) if t]
        if tokens:
            os.makedirs(os.path.dirname(TOKENS_FILE), exist_ok=True)
            # append: tokens of users created on earlier runs stay valid
            with os.fdopen(os.open(TOKENS_FILE, os.O_WRONLY | os.O_CREAT | os.O_APPEND, 0o600), "a") as f:
                f.write(f"# generated {datetime.now():%Y-%m-%d %H:%M}\n" + "\n".join(tokens) + "\n")
            print(f"wrote {len(tokens)} tokens to {TOKENS_FILE}")
        # as in rdm-12, only dev/stage administrators get the administration pages
        allow_administration(next(r for r in roles if r.name == "administrator"))
    current_datastore.commit()
