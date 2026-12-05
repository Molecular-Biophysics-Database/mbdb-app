"""Create or update a work community from app_data/communities/<slug>/, safe to run repeatedly:

    ./run.sh invenio shell scripts/setup_community.py lab59

community.yaml holds the community (its slug, metadata, access) and its members; page.html is its About
page, curation_policy.html its curation policy, logo.png its picture. Missing member accounts are created
with the password of mbdb_user@email.cz (scripts/setup_roles.py test-users creates that one first) and a
public profile. The members become exactly those listed: the others are removed, the PI (role owner) is
added before, as a community always has an owner. Their emails are real people's: local development
(Mailpit) only, a server would email them.
"""

import sys
from datetime import datetime, timezone
from pathlib import Path

import yaml
from invenio_access.permissions import system_identity
from invenio_accounts.proxies import current_datastore
from invenio_communities.communities.records.api import Community
from invenio_communities.members.records.models import MemberModel
from invenio_communities.proxies import current_communities
from invenio_pidstore.errors import PIDDoesNotExistError

from common.workflows.roles import test_user_email

DATA = Path(__file__).parent.parent / "app_data/communities"
AFFILIATION = "Institute of Biotechnology of the Czech Academy of Sciences"


def account(email, name, password_hash):
    user = current_datastore.get_user(email)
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
        print(f"created user {email}")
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
    folder = DATA / slug
    config = yaml.safe_load((folder / "community.yaml").read_text())
    template = current_datastore.get_user(test_user_email("user"))
    if template is None:
        sys.exit("Run scripts/setup_roles.py test-users first: the members get the password of mbdb_user@email.cz.")
    service = current_communities.service

    try:
        existing = Community.pid.resolve(slug)
        community = service.update(system_identity, existing.id, community_data(folder, config, existing))
        print(f"updated community {slug}")
    except PIDDoesNotExistError:
        community = service.create(system_identity, community_data(folder, config))
        print(f"created community {slug}")
    logo = folder / "logo.png"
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
            print(f"added {member['email']} as {role}")
        elif current.role != role:
            service.members.update(system_identity, community.id, {**entity, "role": role})
            print(f"made {member['email']} {role}")
    others = [
        m.user_id
        for m in MemberModel.query.filter_by(community_id=community.id, active=True)
        if m.user_id is not None and m.user_id not in wanted
    ]
    if others:
        service.members.delete(
            system_identity, community.id, {"members": [{"type": "user", "id": str(u)} for u in others]}
        )
        print(f"removed {len(others)} other member(s)")


if __name__ == "__main__":
    if len(sys.argv) < 2:
        sys.exit(f"Usage: invenio shell scripts/setup_community.py <slug>  (one of {sorted(p.name for p in DATA.iterdir())})")
    setup_community(sys.argv[1])
