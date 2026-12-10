"""SIMULATION ONLY: put placeholder objects into the local S3 where rdm-12's files are.

    .venv/bin/python scripts/migration/k8s/local/placeholder_files.py <bundle dir>

The import links each file to its rdm-12 object (s3://<bucket>/<path>) without copying it. Locally
those buckets do not exist, so this creates them in the docker-compose S3 (rustfs) with a small
placeholder at each path, naming the file it stands for. Their checksums do not match the manifest.
S3 address and keys: INVENIO_S3_* from the environment, else the ones in `variables`.
"""

import json
import os
import sys
from pathlib import Path

import boto3
from dotenv import dotenv_values

config = {**dotenv_values(Path(__file__).resolve().parents[4] / "variables"), **os.environ}
s3 = boto3.client(
    "s3",
    endpoint_url=f"{config['INVENIO_S3_PROTOCOL']}://{config['INVENIO_S3_HOST']}:{config['INVENIO_S3_PORT']}",
    aws_access_key_id=config["INVENIO_S3_ACCESS_KEY"],
    aws_secret_access_key=config["INVENIO_S3_SECRET_KEY"],
)
existing = {bucket["Name"] for bucket in s3.list_buckets()["Buckets"]}
count = 0
for item in json.loads((Path(sys.argv[1]) / "manifest.json").read_text()):
    for file in item["files"]:
        bucket, key = file["uri"].removeprefix("s3://").split("/", 1)
        if bucket not in existing:
            s3.create_bucket(Bucket=bucket)
            existing.add(bucket)
        body = f"MBDB migration simulation: placeholder for {file['key']} ({file['size']} bytes in rdm-12)\n"
        s3.put_object(Bucket=bucket, Key=key, Body=body.encode())
        count += 1
print(f"{count} placeholder objects in buckets {sorted(existing)}")
