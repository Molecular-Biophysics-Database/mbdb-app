"""Move the communities' former `institution` custom field (free text) to their organizations, once:

    invenio shell scripts/institution_to_organizations.py

The institution is the ROR organization of exactly that name if ROR has one, otherwise a custom item of the
affiliations vocabulary (as the community settings and the founding request create them now,
common.vocabularies.organization_reference). Deleted communities too: they keep their data.
"""

from invenio_communities.communities.records.api import Community
from invenio_communities.communities.records.models import CommunityMetadata
from invenio_communities.proxies import current_communities
from invenio_db import db

from common.ror import RORError, search_ror
from common.vocabularies import organization_reference


def organization(name):
    try:
        exact = [hit for hit in search_ror(name) if hit["title_l10n"].casefold() == name.casefold()]
    except RORError:
        exact = []
    return organization_reference({"id": exact[0]["id"]} if exact else {"name": name})


if __name__ == "__main__":
    moved = 0
    for model in CommunityMetadata.query.all():
        institution = ((model.json or {}).get("custom_fields") or {}).get("institution")
        if institution is None:
            continue
        community = Community.get_record(model.id)
        organizations = community.metadata.setdefault("organizations", [])
        if institution.strip():
            reference = organization(institution.strip())
            if reference["id"] not in [o.get("id") for o in organizations]:
                organizations.append(reference)
        del community["custom_fields"]["institution"]
        community.commit()
        db.session.commit()
        current_communities.service.indexer.index(community)
        moved += 1
        print(f"{model.slug}: {institution!r} -> {organizations}")
    print(f"{moved} communities moved.")
