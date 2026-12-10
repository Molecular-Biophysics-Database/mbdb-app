"""Accounts of an rdm-12 bundle (accounts.json) into this instance; used by import_bundle.py.

Users are matched by email: an rdm-12 user whose email exists here is that user (nothing of theirs is
overwritten), the others are inserted as they were (password hash, profile, preferences, dates). User
ids differ between the instances: import_accounts() returns rdm-12 id -> id here, for the owners and
requests. Roles are matched by id. Rows already here are skipped, so a second run adds nothing.

API tokens are encrypted with the instance's SECRET_KEY: with rdm-12's in RDM12_SECRET_KEY they are
decrypted and stored encrypted with this instance's key; without it they are skipped (reported).
"""

import os

from invenio_access.models import ActionRoles, ActionUsers
from invenio_accounts.models import Domain, LoginInformation, Role, User, UserIdentity
from invenio_db import db
from invenio_oauth2server.models import Client, Token
from invenio_oauthclient.models import RemoteAccount
from sqlalchemy import String, func, select

TIMESTAMPS = {
    "created", "updated", "confirmed_at", "blocked_at", "verified_at",
    "current_login_at", "last_login_at", "expires",
}  # fmt: skip


def _row(row, **changes):
    """rdm-12 row -> insertable values: timestamps were UTC without time zone."""
    values = {key: f"{value}+00:00" if key in TIMESTAMPS and value else value for key, value in row.items()}
    return {**values, **changes}


def _insert(model, values):
    return db.session.execute(model.__table__.insert().values(**values))


def _exists(model, **filters):
    return db.session.execute(select(model).filter_by(**filters).limit(1)).first() is not None


def _users(rows, report):
    users = {}
    for row in rows:
        existing = User.query.filter(func.lower(User.email) == row["email"].lower()).one_or_none()
        if existing:
            users[row["id"]] = existing.id
            continue
        values = _row(row)
        del values["id"]
        if row["username"] and _exists_username(row["username"]):
            report.append(f"user {row['email']}: username {row['username']} taken here, left empty")
            values["username"] = None
        users[row["id"]] = _insert(User, values).inserted_primary_key[0]
    return users


def _exists_username(username):
    return User.query.filter(func.lower(User.username) == username.lower()).first() is not None


def _tokens(accounts, users, report):
    old_key = os.environ.get("RDM12_SECRET_KEY")
    if not old_key:
        report.append(f"{len(accounts['oauth2server_token'])} API tokens skipped: RDM12_SECRET_KEY not set")
        return
    for row in accounts["oauth2server_client"]:
        if not _exists(Client, client_id=row["client_id"]):
            _insert(Client, _row(row, user_id=users.get(row["user_id"])))
    column_type = Token.__table__.c.access_token.type
    rdm12_type = type(column_type)(String(255), old_key)  # the same encryption, rdm-12's key
    dialect = db.session.get_bind().dialect
    for row in accounts["oauth2server_token"]:
        user_id = users[row["user_id"]]
        try:
            secrets = {
                key: rdm12_type.process_result_value(row[key], dialect) if row[key] else None
                for key in ("access_token", "refresh_token")
            }
        except Exception as e:  # wrong key: never store a token nobody can read
            report.append(f"API token {row['id']} of user {user_id} skipped, not readable with RDM12_SECRET_KEY: {e}")
            continue
        if not _exists(Token, user_id=user_id, client_id=row["client_id"], is_personal=row["is_personal"]):
            values = _row(row, user_id=user_id, **secrets)
            del values["id"]
            _insert(Token, values)  # encrypted with this instance's SECRET_KEY by the column type


def import_accounts(accounts):
    """Insert the accounts; return ({rdm-12 user id: user id here}, [report lines])."""
    report = []
    for row in accounts["accounts_domains"]:
        if not _exists(Domain, domain=row["domain"]):
            _insert(Domain, {key: value for key, value in _row(row).items() if key != "id"})
    users = _users(accounts["accounts_user"], report)

    for row in accounts["accounts_user_login_information"]:
        if not _exists(LoginInformation, user_id=users[row["user_id"]]):
            _insert(LoginInformation, _row(row, user_id=users[row["user_id"]]))
    for row in accounts["accounts_useridentity"]:
        if not _exists(UserIdentity, id=row["id"], method=row["method"]):
            _insert(UserIdentity, _row(row, id_user=users[row["id_user"]]))
    for row in accounts["oauthclient_remoteaccount"]:
        if not _exists(RemoteAccount, user_id=users[row["user_id"]], client_id=row["client_id"]):
            values = _row(row, user_id=users[row["user_id"]])
            del values["id"]
            _insert(RemoteAccount, values)

    roles = {role.name: role.id for role in Role.query}
    for row in accounts["accounts_role"]:
        if row["name"] not in roles:
            _insert(Role, _row(row))
            roles[row["name"]] = row["id"]
    role_ids = {row["id"]: roles[row["name"]] for row in accounts["accounts_role"]}
    user_role = User.roles.property.secondary
    for row in accounts["accounts_userrole"]:
        values = {"user_id": users[row["user_id"]], "role_id": role_ids[row["role_id"]]}
        if not db.session.execute(select(user_role).filter_by(**values)).first():
            db.session.execute(user_role.insert().values(**values))
    for row in accounts["access_actionsusers"]:
        values = {"action": row["action"], "exclude": row["exclude"], "argument": row["argument"],
                  "user_id": users[row["user_id"]]}  # fmt: skip
        if not _exists(ActionUsers, **values):
            _insert(ActionUsers, values)
    for row in accounts["access_actionsroles"]:
        values = {"action": row["action"], "exclude": row["exclude"], "argument": row["argument"],
                  "role_id": role_ids[row["role_id"]]}  # fmt: skip
        if not _exists(ActionRoles, **values):
            _insert(ActionRoles, values)

    _tokens(accounts, users, report)
    db.session.commit()
    return users, report
