"""Roles and test users on app start (common/workflows/roles.finalize_app); run with pytest, no services needed."""

from types import SimpleNamespace

import pytest
from flask import Flask

from common.workflows import roles


@pytest.fixture
def calls(monkeypatch):
    calls = []
    monkeypatch.delenv("FLASK_DEBUG", raising=False)
    monkeypatch.delenv("USERS_PASSWORD", raising=False)
    monkeypatch.setattr(roles, "build_alias_name", lambda name: name)
    monkeypatch.setattr(roles, "setup_roles", lambda: iter(calls.append("roles") or ["administrator"]))
    monkeypatch.setattr(roles, "setup_server_test_users", lambda password, _: calls.append(f"users:{password}"))
    monkeypatch.setattr(roles, "setup_test_users", lambda *_: calls.append("dev users"))
    return calls


def index_exists(monkeypatch, exists):
    client = SimpleNamespace(indices=SimpleNamespace(exists=lambda index: exists))
    monkeypatch.setattr(roles, "current_search_client", client)


def test_nothing_outside_local_development(monkeypatch, calls):
    # e.g. ./run.sh install in a build container: no database or search to touch
    monkeypatch.setattr(roles, "current_search_client", None)
    monkeypatch.setenv("USERS_PASSWORD", "secret")
    roles.finalize_app(Flask(__name__))
    assert calls == []


def test_nothing_before_the_indices_exist(monkeypatch, calls):
    index_exists(monkeypatch, False)
    monkeypatch.setenv("FLASK_DEBUG", "1")
    roles.finalize_app(Flask(__name__))
    assert calls == []


def test_production_fixtures_create_the_roles_only(calls):
    roles.setup_deployment()
    assert calls == ["roles"]


def test_test_deployment_fixtures_create_the_test_users(monkeypatch, calls):
    monkeypatch.setenv("USERS_PASSWORD", "secret")
    roles.setup_deployment()
    assert calls == ["roles", "users:secret"]
