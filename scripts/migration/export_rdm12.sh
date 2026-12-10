#!/usr/bin/env bash
# Database dump of rdm-12 MBDB -> migration bundle for RDM 14 (see README.md):
#
#   scripts/migration/export_rdm12.sh <dump.sql.gz> <bundle dir>
#
# 1. restores the dump into a throwaway PostgreSQL container (mbdb-rdm12-migration, port 5733),
# 2. applies all rdm-12 migrations with the rdm-12 checkout (RDM12_DIR, default ../mbdb-app-rdm-12,
#    needs its .venv),
# 3. exports and converts the records (export_rdm12.py), then removes the container.
# Pack the bundle with: tar czf bundle.tar.gz -C <parent dir> <bundle dir name>
set -euo pipefail

DUMP=$1
BUNDLE=$2
HERE=$(cd "$(dirname "$0")" && pwd)
RDM12_DIR=${RDM12_DIR:-$HERE/../../../mbdb-app-rdm-12}
NAME=mbdb-rdm12-migration
USER=rdm12
PASSWORD=$(openssl rand -hex 16)

docker rm -f "$NAME" >/dev/null 2>&1 || true
trap 'docker rm -f "$NAME" >/dev/null' EXIT
# PostgreSQL 16 as on rdm-12 production
docker run -d --name "$NAME" -e POSTGRES_USER=$USER -e POSTGRES_PASSWORD="$PASSWORD" -e POSTGRES_DB=$USER \
  -p 127.0.0.1:5733:5432 postgres:16 >/dev/null
until docker exec "$NAME" pg_isready -U $USER -d $USER -h 127.0.0.1 >/dev/null 2>&1; do sleep 1; done

echo "--- restore $DUMP"
# --no-owner: the dump's objects belong to the production role
gzip -dc "$DUMP" | sed -E 's/^(ALTER .* OWNER TO ).*;$/-- &/' |
  docker exec -i "$NAME" psql -q -v ON_ERROR_STOP=1 -U $USER -d $USER >/dev/null

echo "--- rdm-12 migrations"
(cd "$RDM12_DIR" &&
  INVENIO_SQLALCHEMY_DATABASE_URI="postgresql+psycopg2://$USER:$PASSWORD@127.0.0.1:5733/$USER" \
    .venv/bin/invenio alembic upgrade heads 2>&1 | grep 'Running upgrade' || true)

echo "--- export"
python3 "$HERE/export_rdm12.py" "docker exec -i $NAME psql -U $USER -d $USER" "$BUNDLE"
