"""Create or update a community from app_data/communities/<slug>/ (common/app_data.py), safe to run repeatedly:

    ./run.sh invenio shell scripts/setup_community.py lab59

community.yaml holds the community (its slug, metadata, access) and its members; page.html is its About
page, curation_policy.html its curation policy, logo.png its picture. Missing member accounts are created
with the password of mbdb_user@email.cz (scripts/setup_roles.py test-users creates that one first) and a
public profile. The members become exactly those listed: the others are removed, the PI (role owner) is
added before, as a community always has an owner. Their emails are real people's: local development
(Mailpit) only, a server would email them.
"""

import sys

from common.app_data import DATA, setup_community

if __name__ == "__main__":
    if len(sys.argv) < 2:
        sys.exit(f"Usage: invenio shell scripts/setup_community.py <slug>  (one of {sorted(p.name for p in DATA.iterdir())})")
    setup_community(sys.argv[1])
