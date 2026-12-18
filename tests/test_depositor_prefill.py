"""The signed-in user as the deposit form's Depositor (common/ui.py current_user_person); run with pytest, no
services needed: the user and the ORCID login are stubbed."""

from types import SimpleNamespace

import pytest

import common.ui as ui


@pytest.fixture
def orcid_logins(monkeypatch):
    logins = {}

    class Query:
        def filter_by(self, id_user, method):
            found = logins.get(id_user) if method == "orcid" else None
            return SimpleNamespace(first=lambda: SimpleNamespace(id=found) if found else None)

    monkeypatch.setattr(ui, "UserIdentity", SimpleNamespace(query=Query()))
    return logins


def user(full_name=None, user_id=1):
    return SimpleNamespace(id=user_id, user_profile={"full_name": full_name} if full_name is not None else {})


def test_the_last_word_is_the_family_name(orcid_logins):
    assert ui.current_user_person(user("Jan Maria Novák")) == {"given_name": "Jan Maria", "family_name": "Novák"}


def test_the_orcid_login_gives_the_identifier(orcid_logins):
    orcid_logins[1] = "0000-0002-1825-0097"
    assert ui.current_user_person(user("Novák")) == {
        "family_name": "Novák",
        "identifiers": ["orcid:0000-0002-1825-0097"],
    }


def test_nothing_known_is_none(orcid_logins):
    assert ui.current_user_person(user("  ")) is None
    assert ui.current_user_person(user()) is None
