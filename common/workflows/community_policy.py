"""Who does what with a work community (invenio.cfg sets it as COMMUNITIES_PERMISSION_POLICY); the community
roles, owner (the PI) and member: invenio.cfg, configure_communities."""

from invenio_communities.generators import CommunityMembers, CommunityOwners, CommunitySelfMember
from invenio_records_permissions.generators import SystemProcess
from oarepo_config.communities import DefaultCommunitiesPermissionPolicy
from oarepo_workflows.services.permissions.generators import UserWithRole

from .generators import NotAdministrator


class MbdbCommunitiesPermissionPolicy(DefaultCommunitiesPermissionPolicy):
    # nobody creates communities directly: a user asks for one, an administrator accepts, and the accepted
    # request creates it with the user as its PI (common/requests/community_founding.py). Administrators are
    # never seen in a community, they manage all of them by their site role (below)
    can_create = (SystemProcess(),)
    # administrators reach the community settings to delete or fix a community
    can_update = (CommunityOwners(), UserWithRole("administrator"), SystemProcess())
    # deleting is discouraged (move the records first), so it is left to administrators
    can_delete = (UserWithRole("administrator"), SystemProcess())
    # the organizations come from the founding request and are locked: the PI's settings keep them
    # (common/workflows/community.py, CommunityOrganizationsComponent; the settings field: can_delete)
    can_update_organizations = (UserWithRole("administrator"), SystemProcess())
    can_invite_owners = (UserWithRole("administrator"), SystemProcess())
    # administrators manage the members of any community with any role, e.g. invite a new PI and make the
    # previous one a member (scripts/change_pi.py does the same); the PI manages only members
    _admin = (UserWithRole("administrator"),)
    can_members_invite = (*DefaultCommunitiesPermissionPolicy.can_members_invite, *_admin)
    # everyone, the PI too, makes their own membership public or hidden (as in invenio; oarepo's policy leaves
    # it out); invenio refuses a change of one's own role
    can_members_update = (*DefaultCommunitiesPermissionPolicy.can_members_update, CommunitySelfMember(), *_admin)
    can_members_delete = (*DefaultCommunitiesPermissionPolicy.can_members_delete, *_admin)
    can_members_bulk_update = (*DefaultCommunitiesPermissionPolicy.can_members_bulk_update, *_admin)
    can_members_bulk_delete = (*DefaultCommunitiesPermissionPolicy.can_members_bulk_delete, *_admin)
    # every member sees who is in the community (managing them stays with the PI, above)
    can_members_search = (*DefaultCommunitiesPermissionPolicy.can_members_search, CommunityMembers(), *_admin)
    can_search_invites = (*DefaultCommunitiesPermissionPolicy.can_search_invites, *_admin)
    can_search_membership_requests = (*DefaultCommunitiesPermissionPolicy.can_search_membership_requests, *_admin)
    # the community's Members and Requests tabs; its Records tab with the drafts: ui/choose_method
    can_members_search_public = (*DefaultCommunitiesPermissionPolicy.can_members_search_public, CommunityMembers(), *_admin)
    can_search_requests = (*DefaultCommunitiesPermissionPolicy.can_search_requests, *_admin)
    can_request_membership = (*DefaultCommunitiesPermissionPolicy.can_request_membership, NotAdministrator())
