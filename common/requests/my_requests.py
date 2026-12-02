"""The dashboard's "Shared with me" requests also list those sent to the user's roles, e.g. reviewer_bli.

Invenio lists only the requests created by the user or received by them as a user; a role's
requests were in no tab. They go to "Shared with me", where the header's "Requests to review"
leads, not to "My requests", which stays the user's own. The roles are those the user has when
searching, so a reviewer added later sees the requests sent before.
"""

from invenio_search.engine import dsl
from oarepo_communities.services.params import CommunitiesSharedOrMyRequestsParam

# Invenio's query (shared through the topic's grants, not my requests); patched instead of
# subclassed because oarepo-communities puts its class into the search options in its
# finalize_app, whose order against ours is not fixed
_shared_query = CommunitiesSharedOrMyRequestsParam._generate_shared_with_me_query


def _shared_with_me_query(self, identity):
    roles = [need.value for need in identity.provides if need.method == "role"]
    sent_to_my_roles = dsl.Q("terms", **{"receiver.group": roles}) & ~self._generate_my_requests_query(identity)
    return dsl.Q("bool", should=[_shared_query(self, identity), sent_to_my_roles])


def include_role_requests():
    CommunitiesSharedOrMyRequestsParam._generate_shared_with_me_query = _shared_with_me_query
