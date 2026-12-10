#!/usr/bin/env bash
# Run the import Job on OrbStack's Kubernetes, into a fresh RDM 14 like a newly deployed stage:
#
#   scripts/migration/k8s/local/simulate.sh <bundle dir from export_rdm12.sh>
#
# What stands in for stage:
#   the deployed RDM 14     -> fresh_instance.sh: an empty instance (database mbdb-migtest, own search
#                              prefix, Redis, RabbitMQ vhost) on the docker-compose services; the
#                              development instance is not touched
#   S3 with the bundle      -> the docker-compose S3 (rustfs), bucket mbdb-migration
#   rdm-12's file buckets   -> placeholder objects at the same paths in that S3 (placeholder_files.py)
#   the app image           -> docker/Dockerfile.production built here (+ current scripts/migration)
#   the app's configuration -> app.env, app-secrets.env (DOI_PREFIX: the DataCite test prefix)
# Needs: OrbStack with Kubernetes on (`orb start k8s`), docker-compose stack up.
set -euo pipefail

BUNDLE=$(cd "$1" && pwd)
HERE=$(cd "$(dirname "$0")" && pwd)
REPO=$(cd "$HERE/../../../.." && pwd)
KUBECTL=(kubectl --context orbstack -n mbdb-migration)
aws() { docker run --rm -e AWS_ACCESS_KEY_ID=aa-mbdb-app-aa -e AWS_SECRET_ACCESS_KEY=aaa-mbdb-app-aaa \
          -v "$BUNDLE/..:/work" amazon/aws-cli:2.22.35 --endpoint-url http://host.orb.internal:9000 "$@"; }

echo "--- image"
if ! docker image inspect mbdb-app:local >/dev/null 2>&1; then
  docker build -f "$REPO/docker/Dockerfile.production" -t mbdb-app:local "$REPO"
fi
# the current import scripts on top, so editing them needs no full rebuild (in production they are in the image)
printf 'FROM mbdb-app:local\nCOPY scripts/migration /repository/scripts/migration\n' |
  docker build -q -t mbdb-app:migration-sim -f - "$REPO"

echo "--- fresh RDM 14 (the newly deployed stage)"
"$HERE/fresh_instance.sh"

echo "--- rdm-12 files: placeholders at their original S3 paths"
"$REPO/.venv/bin/python" "$HERE/placeholder_files.py" "$BUNDLE"

echo "--- bundle -> S3"
# the Job expects the folder "bundle" in the archive
tar czf "$BUNDLE/../bundle.tar.gz" --no-xattrs --exclude import-report.json -s "|^$(basename "$BUNDLE")|bundle|" \
  -C "$BUNDLE/.." "$(basename "$BUNDLE")"
aws s3 mb s3://mbdb-migration >/dev/null 2>&1 || true
aws s3 cp /work/bundle.tar.gz s3://mbdb-migration/bundle.tar.gz

echo "--- Job"
"${KUBECTL[@]}" delete job mbdb-import-rdm12 --ignore-not-found
kubectl --context orbstack apply -k "$HERE"
"${KUBECTL[@]}" wait --for=condition=Ready pod -l job-name=mbdb-import-rdm12 --timeout=300s ||
  "${KUBECTL[@]}" wait --for=jsonpath='{.status.phase}'=Succeeded pod -l job-name=mbdb-import-rdm12 --timeout=1s
"${KUBECTL[@]}" logs -f job/mbdb-import-rdm12 -c import | grep -vE '^\{|DEBUG|Cannot generate|already registered'
"${KUBECTL[@]}" wait --for=condition=Complete job/mbdb-import-rdm12 --timeout=10s
