from invenio_access.permissions import system_identity
from invenio_records_resources.services.records.components import ServiceComponent
from invenio_records_resources.services.uow import RecordCommitOp
from invenio_requests.proxies import current_requests_service
from invenio_requests.records.api import Request
from invenio_requests.resolvers.registry import ResolverRegistry
from invenio_search.engine import dsl
from oarepo_requests.utils import create_query_term_for_reference


class CloseOpenRequestsOnDraftDeleteComponent(ServiceComponent):
    """Cancel open requests on a draft that is deleted for good.

    Otherwise the request stays open with a topic that no longer resolves and
    every later comment notification fails with PIDDoesNotExistError.
    """

    def delete_draft(self, identity, draft=None, record=None, force=False, **kwargs):
        if record is not None:
            # a published record remains, so the topic still resolves
            return
        topic_ref = ResolverRegistry.reference_entity(draft, raise_=True)
        hits = current_requests_service.search(
            system_identity,
            extra_filter=dsl.Q(
                "bool",
                must=[
                    create_query_term_for_reference("topic", topic_ref),
                    dsl.Q("term", is_open=True),
                ],
            ),
        ).hits
        for hit in hits:
            request = Request.get_record(hit["id"])
            # set the status directly: running the cancel action would send notifications that resolve the topic
            request.status = "cancelled"
            self.uow.register(
                RecordCommitOp(request, indexer=current_requests_service.indexer)
            )
