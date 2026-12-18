"""Create the roles used by common/workflows, safe to run repeatedly:

    invenio shell scripts/setup_roles.py                 # production: roles only
    invenio shell scripts/setup_roles.py test-users    # dev/stage: also a user for each role

Reviewer roles follow the registered models. The app also adds the missing ones on every start, and
their test users in local development (FLASK_DEBUG) or where USERS_PASSWORD is set (the test
deployment), see common/workflows/roles.py.
In production assign people with `invenio roles add <email> <role>`.
The test users' password is asked for, or taken from USERS_PASSWORD.
test-users also writes a REST token for each new test user to ~/Desktop/mbdb_localdev_tokens.txt.
"""

import getpass
import os
import sys

from flask_security.utils import hash_password
from invenio_accounts.proxies import current_datastore

from common.workflows.roles import allow_administration, setup_roles, setup_test_users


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
