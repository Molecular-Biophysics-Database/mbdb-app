"""Create the roles used by common/workflows, safe to run repeatedly:

    invenio shell scripts/setup_roles.py                 # production: roles only
    invenio shell scripts/setup_roles.py test-users    # dev/stage: also a user for each role

Reviewer roles follow the registered models. In local development (FLASK_DEBUG) the app adds
the missing ones and their test users on start, see common/workflows/roles.py.
In production assign people with `invenio roles add <email> <role>`.
The test users' password is asked for, or taken from USERS_PASSWORD.
test-users also writes a REST token for each new test user to ~/Desktop/mbdb_localdev_tokens.txt.
"""

import getpass
import os
import sys

from flask_security.utils import hash_password
from invenio_access.models import ActionRoles
from invenio_accounts.proxies import current_datastore
from invenio_db import db

from common.workflows.roles import setup_roles, setup_test_users


def allow_administration(role):
    # aip-access: the RO-Crate archive of records (oarepo_formats rocrate-aip export)
    for action in ("administration-access", "administration-moderation", "aip-access"):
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
        setup_test_users(hash_password(password), roles)
        # as in rdm-12, only dev/stage administrators get the administration pages
        allow_administration(next(r for r in roles if r.name == "administrator"))
    current_datastore.commit()
