#!/bin/bash
set -euo pipefail

# Script to populate roles in localdev.
# --- ANSI Color Codes ---
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[0;33m'
CYAN='\033[0;36m'
NC='\033[0m'
# ------------------------

# ---- Config that MUST match stage_setup.sh ----
DOMAIN="email.cz"
METHODS=(mst bli spr itc mp)
BASE_ROLES=(editor administrator)

# Helper to run command quietly - suppress stdout+stderr
quiet() { "$@" >/dev/null 2>&1; }

# Helper to run command, suppress stdout, capture stderr
capture_err() {
  local err
  err=$({ "$@" >/dev/null; } 2>&1) || { printf '%s' "$err"; return 1; }
  printf '%s' "$err"
  return 0
}

unset USERS_PASSWORD

# Password Setup
if [ -z "${USERS_PASSWORD:-}" ]; then
  echo -e "${RED}ERROR: USERS_PASSWORD is not set${NC}" >&2
  echo -e "${CYAN}--- User Password Setup ---${NC}"
  echo -e "Please enter the password for default users (reviewers, editor, administrator):"

  while true; do
    read -r -s -p "Password: " USERS_PASSWORD; echo
    read -r -s -p "Confirm password: " USERS_PASSWORD_CONFIRM; echo

    if [ -z "$USERS_PASSWORD" ]; then
      echo -e "${RED}Password cannot be empty.${NC}"
      continue
    fi

    if [ "$USERS_PASSWORD" != "$USERS_PASSWORD_CONFIRM" ]; then
      echo -e "${RED}Passwords do not match. Try again.${NC}"
      continue
    fi

    break
  done

  export USERS_PASSWORD
fi

echo -e "${CYAN}--- Creating system roles ---${NC}"
ROLES=(editor administrator)

# Create roles if they do not exist locally (quiet Invenio output)
for role in "${ROLES[@]}"; do
  if quiet invenio roles create "$role"; then
    echo -e "${GREEN}Created role '$role'${NC}"
  else
    # We intentionally don't print Invenio's error noise
    echo -e "${YELLOW}Role '$role' already exists. Skipping.${NC}"
  fi
done

echo -e "${CYAN}--- Running stage setup (user creation) script ---${NC}"
bash -e "$(dirname "$0")/../scripts/stage_setup.sh"
echo -e "${CYAN}--- Role and User setup complete ---${NC}"

echo -e "${CYAN}--- Generating REST tokens and writing instructions to Desktop ---${NC}"

# Desktop output
DESKTOP_DIR="${HOME}/Desktop"
OUTPUT_FILE="${DESKTOP_DIR}/mbdb_localdev_tokens.txt"
mkdir -p "$DESKTOP_DIR"
: > "$OUTPUT_FILE"
chmod 600 "$OUTPUT_FILE"

# Build the list of users that exist after stage_setup.sh
declare -a USERS=()
USERS+=("mbdb_user@email.cz")

for m in "${METHODS[@]}"; do
  USERS+=("mbdb_reviewer_${m}@${DOMAIN}")
done

for r in "${BASE_ROLES[@]}"; do
  USERS+=("mbdb_${r}@${DOMAIN}")
done

# Write header
{
  echo "# MBDB localdev tokens"
  echo "# Generated on: $(date)"
  echo
  echo "# Usage:"
  echo "#   source <(grep -A2 \"User: test@test.org\" \"$OUTPUT_FILE\" | tail -n 2)"
  echo "# or just copy/paste the export line you need."
  echo
} >> "$OUTPUT_FILE"

# Token generation
# Note: token names should be unique per user to avoid collisions on reruns.
# If tokens with the same name already exist, Invenio may fail. We handle that gracefully.
for email in "${USERS[@]}"; do
  localpart="${email%@*}"
  token_name="resttest-${localpart}"

  # Create token quietly but capture output (the token itself)
  token=""
  if token=$(invenio tokens create -n "$token_name" -u "$email" 2>/dev/null); then
    {
      echo "User: $email"
      echo "export REPOTOKEN=\"$token\""
      echo "echo \$REPOTOKEN"
      echo
    } >> "$OUTPUT_FILE"
    echo -e "${GREEN}Token created for '$email'${NC}"
  else
    echo -e "${YELLOW}Token NOT created for '$email' (maybe already exists: '$token_name'). Skipping.${NC}"
  fi
done

echo -e "${GREEN}Token instructions written to:${NC} $OUTPUT_FILE"

echo -e "${CYAN}--- Granting administration access to administrator for local dev ---${NC}"
if ! err=$(invenio access allow administration-access role administrator 2>&1 >/dev/null); then
  if echo "$err" | grep -qiE "already|exists"; then
    echo -e "${YELLOW}Administrator already has administration-access assigned. Skipping.${NC}"
  else
    echo -e "${RED}FATAL ERROR granting administration-access:${NC}" >&2
    echo -e "${RED}$err${NC}" >&2
    exit 1
  fi
else
  echo -e "${GREEN}Granted administration-access to role 'administrator'.${NC}"
fi

if ! err=$(invenio access allow administration-moderation role administrator 2>&1 >/dev/null); then
  if echo "$err" | grep -qiE "already|exists"; then
    echo -e "${YELLOW}Administrator already has administration-moderation assigned. Skipping.${NC}"
  else
    echo -e "${RED}FATAL ERROR granting administration-moderation:${NC}" >&2
    echo -e "${RED}$err${NC}" >&2
    exit 1
  fi
else
  echo -e "${GREEN}Granted administration-moderation to role 'administrator'.${NC}"
fi

# RustFS (unlike MinIO) sends no CORS headers by default, so the browser cannot PUT
# multipart upload parts straight to S3 and large-file uploads hang at 0%.
echo -e "${CYAN}--- Allowing browser uploads to the local S3 bucket (CORS, multipart clean-up) ---${NC}"
cat > /tmp/mbdb_s3_cors.py <<'PY'
import boto3
from botocore.config import Config
from flask import current_app as app
from invenio_files_rest.models import Location

c = app.config
bucket = Location.get_default().uri.replace("s3://", "").split("/")[0]
s3 = boto3.client(
    "s3",
    endpoint_url=c["S3_ENDPOINT_URL"],
    aws_access_key_id=c["S3_ACCESS_KEY_ID"],
    aws_secret_access_key=c["S3_SECRET_ACCESS_KEY"],
    region_name=c.get("S3_REGION_NAME") or "us-east-1",
    config=Config(signature_version="s3v4"),
)
s3.put_bucket_cors(
    Bucket=bucket,
    CORSConfiguration={"CORSRules": [{
        "AllowedOrigins": ["https://127.0.0.1:5000", "https://localhost:5000"],
        "AllowedMethods": ["GET", "PUT", "POST", "HEAD"],
        "AllowedHeaders": ["*"],
        "ExposeHeaders": ["ETag"],
        "MaxAgeSeconds": 3600,
    }]},
)
# S3 keeps parts of an abandoned multipart upload (and bills for them) until it is aborted.
# 7 days = S3_UPLOAD_URL_EXPIRATION, after which the upload could not be resumed anyway.
s3.put_bucket_lifecycle_configuration(
    Bucket=bucket,
    LifecycleConfiguration={"Rules": [{
        "ID": "abort-incomplete-multipart-uploads",
        "Status": "Enabled",
        "Filter": {"Prefix": ""},
        "AbortIncompleteMultipartUpload": {"DaysAfterInitiation": 7},
    }]},
)
PY
out=$(invenio shell --no-term-title /tmp/mbdb_s3_cors.py 2>&1) && rc=0 || rc=$?
if [ "$rc" -eq 0 ] && ! grep -q "Traceback" <<<"$out"; then
  echo -e "${GREEN}CORS and multipart clean-up rule set on the local S3 bucket.${NC}"
else
  err=$(grep -A3 -E "Error|Traceback" <<<"$out" | tail -5)
  echo -e "${RED}FATAL ERROR setting S3 bucket CORS or lifecycle:${NC}" >&2
  echo -e "${RED}$err${NC}" >&2
  exit 1
fi
rm -f /tmp/mbdb_s3_cors.py
