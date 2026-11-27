"""The dashboard's "My requests" also lists the requests sent to the user's roles, e.g. reviewer_bli.

Invenio lists only the requests created by the user or received by them as a user; a role's
requests were in no tab. The roles are those the user has when searching, so a reviewer added
later sees the requests sent before.
"""

from invenio_search.engine import dsl
from oarepo_communities.services.params import CommunitiesSharedOrMyRequestsParam

# oarepo-communities' query (created by me, received by me or my communities), which replaced Invenio's;
# patched instead of subclassed because oarepo-communities puts its class into the search options
# in its finalize_app, whose order against ours is not fixed
_communities_query = CommunitiesSharedOrMyRequestsParam._generate_my_requests_query


def _my_requests_query(self, identity):
    roles = [need.value for need in identity.provides if need.method == "role"]
    return dsl.Q(
        "bool",
        should=[_communities_query(self, identity), dsl.Q("terms", **{"receiver.group": roles})],
    )


def include_role_requests():
    CommunitiesSharedOrMyRequestsParam._generate_my_requests_query = _my_requests_query
