import logging

from flask import g
from flask_login import current_user
from invenio_records_resources.references import EntityGrant
from invenio_requests.proxies import current_requests_service
from invenio_search.engine import dsl, search

log = logging.getLogger(__name__)


def count_waiting_requests(identity):
    """Number of open requests waiting for the identity to decide: sent to them, to one of their roles
    (e.g. the reviewers of a method, the administrators) or to their community role (the PI). The
    request's receiver grants (as oarepo-communities' "My requests" on the dashboard); not their own."""
    tokens = [EntityGrant("receiver", need).token for need in identity.provides]
    return current_requests_service.search(
        identity,
        params={"size": 1},
        extra_filter=dsl.Q("term", status="submitted")
        & dsl.Q("terms", grants=tokens)
        & ~dsl.Q("term", **{"created_by.user": str(identity.id)}),
    ).total


def waiting_requests_count():
    """For templates; the header is on every page, so a search failure must not break it."""
    if not current_user.is_authenticated:
        return 0
    if "waiting_requests_count" not in g:
        try:
            g.waiting_requests_count = count_waiting_requests(g.identity)
        except search.OpenSearchException:
            log.exception("Could not count the waiting requests")
            g.waiting_requests_count = 0
    return g.waiting_requests_count
