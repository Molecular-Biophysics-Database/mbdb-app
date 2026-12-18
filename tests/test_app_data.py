"""Test data of the test deployment (common/app_data.load_test_data); run with pytest, no services needed."""

from types import SimpleNamespace

import pytest
from invenio_pidstore.errors import PIDDoesNotExistError

from common import app_data


@pytest.fixture
def calls(monkeypatch):
    calls = []
    monkeypatch.setenv("USERS_PASSWORD", "secret")
    monkeypatch.setattr(app_data, "current_datastore", SimpleNamespace(get_user_by_email=lambda email: email))
    monkeypatch.setattr(app_data, "setup_deployment", lambda: None)  # roles and test users need the app
    monkeypatch.setattr(app_data, "setup_community", lambda slug: calls.append(f"community:{slug}"))
    monkeypatch.setattr(app_data, "upload", lambda path, owner_email: calls.append(f"{path.parent.name}:{owner_email}"))
    return calls


def community_exists(monkeypatch, exists):
    def resolve(slug):
        if not exists:
            raise PIDDoesNotExistError("comid", slug)

    monkeypatch.setattr(app_data.Community, "pid", SimpleNamespace(resolve=resolve))


def test_a_new_test_deployment_gets_the_community_and_one_sample_per_method(monkeypatch, calls):
    community_exists(monkeypatch, False)
    app_data.TestDataFixture(search_paths=[], filename="test_data.yaml").load()
    assert calls == ["community:test"] + [f"{m}:mbdb_user@email.cz" for m in ("bli", "itc", "mp", "mst", "spr")]


def test_nothing_twice(monkeypatch, calls):
    community_exists(monkeypatch, True)
    app_data.load_test_data()
    assert calls == []


def test_nothing_without_users_password(monkeypatch, calls):
    community_exists(monkeypatch, False)
    monkeypatch.delenv("USERS_PASSWORD")
    app_data.load_test_data()
    assert calls == []


def test_the_test_community_has_the_test_users():
    config = app_data.yaml.safe_load((app_data.DATA / "test/community.yaml").read_text())
    data = app_data.community_data(app_data.DATA / "test", config)
    assert data["custom_fields"] == {"workflow": "community"}
    assert [m["email"] for m in config["members"] if m.get("role") == "owner"] == ["mbdb_pi@email.cz"]
