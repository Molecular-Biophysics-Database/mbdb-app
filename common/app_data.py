"""Communities from app_data/communities/<slug>/, and the test data of the test deployment.

``setup_community`` is used by scripts/setup_community.py (local development: lab59) and by
``load_test_data``, which ``invenio rdm-records fixtures`` (the last step of ``invenio-cli services setup``)
runs after the vocabularies, as the ``oarepo.fixtures`` entry point ``test_data`` (pyproject.toml), where
USERS_PASSWORD is set: the test community and
one sample draft per method.
"""

import logging
import os
from datetime import datetime, timezone
from pathlib import Path

import yaml
from invenio_access.permissions import system_identity
from invenio_accounts.proxies import current_datastore
from invenio_communities.communities.records.api import Community
from invenio_communities.members.records.models import MemberModel
from invenio_communities.proxies import current_communities
from invenio_db import db
from invenio_pidstore.errors import PIDDoesNotExistError

from common.samples.upload_data import upload
from common.workflows.roles import setup_deployment, test_user_email

log = logging.getLogger(__name__)

DATA = Path(__file__).parent.parent / "app_data/communities"
SAMPLES = Path(__file__).parent / "samples"
AFFILIATION = "Institute of Biotechnology of the Czech Academy of Sciences"
TEST_COMMUNITY = "test"


def account(email, name, password_hash):
    user = current_datastore.get_user_by_email(email)
    if user is None:
        user = current_datastore.create_user(
            email=email,
            password=password_hash,
            active=True,
            confirmed_at=datetime.now(timezone.utc),
            user_profile={"full_name": name, "affiliations": AFFILIATION},
            # the PI finds them when inviting, others see their name in requests
            preferences={"visibility": "public"},
        )
        log.warning("created user %s", email)
    # each on its own: Invenio indexes only the users not flushed before the commit
    current_datastore.commit()
    return user


def community_data(folder, config, existing=None):
    existing = existing or {}
    data = {"slug": config["slug"], "access": {**existing.get("access", {}), **config["access"]}}
    data["metadata"] = {
        **config["metadata"],
        "page": (folder / "page.html").read_text(),
        "curation_policy": (folder / "curation_policy.html").read_text(),
    }
    data["custom_fields"] = {**existing.get("custom_fields", {}), **config.get("custom_fields", {})}
    return data


def setup_community(slug):
    """Create or update the community, safe to run repeatedly.

    Missing member accounts get the password of mbdb_user@email.cz. The members become exactly
    those listed: the others are removed, the PI (role owner) is added before, as a community
    always has an owner.
    """
    folder = DATA / slug
    config = yaml.safe_load((folder / "community.yaml").read_text())
    template = current_datastore.get_user_by_email(test_user_email("user"))
    if template is None:
        raise RuntimeError("No mbdb_user@email.cz (scripts/setup_roles.py test-users): the members get its password.")
    service = current_communities.service

    try:
        existing = Community.pid.resolve(slug)
        community = service.update(system_identity, existing.id, community_data(folder, config, existing))
        log.warning("updated community %s", slug)
    except PIDDoesNotExistError:
        community = service.create(system_identity, community_data(folder, config))
        log.warning("created community %s", slug)
    logo = folder / "logo.png"
    if logo.exists():
        with logo.open("rb") as stream:
            service.update_logo(system_identity, community.id, stream, content_length=logo.stat().st_size)

    wanted = {}
    # the owner first: removing the others must not leave the community without one
    for member in sorted(config["members"], key=lambda m: m.get("role") != "owner"):
        user = account(member["email"], member["name"], template.password)
        role = member.get("role", "member")
        wanted[user.id] = role
        current = MemberModel.query.filter_by(community_id=community.id, user_id=user.id, active=True).one_or_none()
        entity = {"members": [{"type": "user", "id": str(user.id)}]}
        if current is None:
            service.members.add(system_identity, community.id, {**entity, "role": role})
            log.warning("added %s as %s", member["email"], role)
        elif current.role != role:
            service.members.update(system_identity, community.id, {**entity, "role": role})
            log.warning("made %s %s", member["email"], role)
    others = [
        m.user_id
        for m in MemberModel.query.filter_by(community_id=community.id, active=True)
        if m.user_id is not None and m.user_id not in wanted
    ]
    if others:
        service.members.delete(
            system_identity, community.id, {"members": [{"type": "user", "id": str(u)} for u in others]}
        )
        log.warning("removed %d other member(s)", len(others))


def load_test_data():
    """Test deployment: the test community and the rdm-12 sample of each method as a draft of mbdb_user.

    Only where USERS_PASSWORD is set, once the test users exist (roles.setup_deployment), and once: nothing
    when the test community exists already, so running the fixtures again adds no drafts.
    """
    if not os.environ.get("USERS_PASSWORD") or current_datastore.get_user_by_email(test_user_email("pi")) is None:
        return
    try:
        Community.pid.resolve(TEST_COMMUNITY)
        return
    except PIDDoesNotExistError:
        pass
    try:
        setup_community(TEST_COMMUNITY)
        for path in sorted(SAMPLES.glob("*/rdm12-*-converted.json")):
            upload(path, owner_email=test_user_email("user"))
            log.warning("uploaded sample %s", path.name)
    except Exception:
        # the test data must not fail the deployment
        db.session.rollback()
        log.warning("could not load the test data", exc_info=True)


class TestDataFixture:
    """The oarepo.fixtures entry point: oarepo-runtime calls ``load()`` after Invenio's fixtures."""

    __test__ = False  # not a pytest test class

    def __init__(self, search_paths, filename):
        pass

    def load(self):
        setup_deployment()  # the test data needs the test users
        load_test_data()
