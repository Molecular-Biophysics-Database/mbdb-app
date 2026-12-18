"""Make a user the PI (owner) of a community; the previous PI stays in it as a member:

    invenio shell scripts/change_pi.py <community slug> <new PI email>

The PI can not hand the community over in the app (common/workflows/README.md, "Changing the PI"):
an MBDB administrator runs this once the institution confirmed the change (or does it in the community's
Members tab: invites the new PI as "PI (community owner)", then makes the previous one a member).
"""

import sys

from invenio_access.permissions import system_identity
from invenio_accounts.proxies import current_datastore
from invenio_communities.members.records.api import Member
from invenio_communities.proxies import current_communities

if __name__ == "__main__":
    if len(sys.argv) != 3:
        sys.exit(__doc__)
    slug, email = sys.argv[1:]
    user = current_datastore.get_user_by_email(email)
    if user is None:
        sys.exit(f"No user {email}, they have to sign up first.")
    community_id = current_communities.service.read(system_identity, slug).id
    members = current_communities.service.members
    new_pi = [{"type": "user", "id": str(user.id)}]

    # the new PI first: Invenio refuses a community without an owner
    if Member.get_members(community_id, new_pi):
        members.update(system_identity, community_id, {"members": new_pi, "role": "owner"})
    else:
        members.add(system_identity, community_id, {"members": new_pi, "role": "owner"})
    previous = [
        {"type": "user", "id": str(m.user_id)}
        for m in Member.get_members(community_id)
        if m.role == "owner" and m.user_id and m.user_id != user.id
    ]
    if previous:
        members.update(system_identity, community_id, {"members": previous, "role": "member"})

    print(f"{email} is the PI of {slug}, {len(previous)} previous PI(s) are members now.")
