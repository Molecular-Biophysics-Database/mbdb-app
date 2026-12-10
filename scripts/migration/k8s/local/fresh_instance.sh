#!/usr/bin/env bash
# SIMULATION ONLY: an empty RDM 14 instance next to the development one, standing in for a newly deployed
# stage: its own database (mbdb-migtest), search index prefix, Redis databases and RabbitMQ vhost on the
# docker-compose services. Deletes and recreates it on every run; the development instance is not touched.
# Set up as `./run.sh services setup` does, with the development instance's DataCite test settings.
set -euo pipefail

REPO=$(cd "$(dirname "$0")/../../../.." && pwd)
# shellcheck source=migtest.env
source "$(dirname "$0")/migtest.env"
DB=mbdb-app-14-db-1
MQ=mbdb-app-14-mq-1

docker exec $DB dropdb -U mbdb-app --if-exists --force mbdb-migtest
docker exec $DB createdb -U mbdb-app mbdb-migtest
docker exec $MQ rabbitmqctl delete_vhost migtest >/dev/null 2>&1 || true
docker exec $MQ rabbitmqctl add_vhost migtest >/dev/null
docker exec $MQ rabbitmqctl set_permissions -p migtest mbdb-app ".*" ".*" ".*" >/dev/null
for n in 10 11 12 13 14; do docker exec mbdb-app-14-cache-1 redis-cli -n $n flushdb >/dev/null; done
curl -sf -XDELETE "http://127.0.0.1:9400/${INVENIO_SEARCH_INDEX_PREFIX}*" >/dev/null || true

invenio() { "$REPO/.venv/bin/invenio" "$@" 2>&1 | grep -E "^(Created|Role|Location|Queues|created)" || true; }
invenio db init create
invenio files location create --default default-location s3://default
invenio roles create admin
invenio access allow superuser-access role admin
invenio index init
invenio rdm-records custom-fields init
invenio communities custom-fields init
invenio rdm fixtures
invenio rdm-records fixtures
invenio queues declare
invenio shell "$REPO/scripts/setup_roles.py"
docker exec $DB sh -c "pg_dump -U mbdb-app -d mbdb-app --data-only -t community_doi_settings | psql -q -U mbdb-app -d mbdb-migtest" >/dev/null
echo "fresh instance mbdb-migtest ready"
