"""Writes every workspace's data into the side namespace and the Backblaze B2 bucket.
Runs in the cluster:

    development/showcase/seed.sh [workspace…]

Safe to rerun: each table, folder and file this kit owns is written again.
Object storage is one B2 bucket with a folder per data set (`bucket` below is a
folder); the databases, the Iceberg catalog and Azure blob run in the namespace.
"""

from __future__ import annotations

import datetime as dt
import importlib
import io
import json
import os
import pathlib
import sys
import tempfile
from typing import Any

import boto3
import documents
import psycopg2
import psycopg2.extras
import pyarrow as pa
import pyarrow.parquet as pq
import requests

ENV = os.environ
NS = ENV.get("SOURCES_NAMESPACE", "showcase-sources")
ICEBERG, PG = f"http://iceberg.{NS}.svc:8181", f"postgres.{NS}.svc"
# Backblaze B2: the bucket and the key that may write to it (the chart's Secret).
S3, REGION, BUCKET = ENV["b2Endpoint"], ENV["b2Region"], ENV["b2Bucket"]
ADMIN = {"aws_access_key_id": ENV["b2MaintainKeyId"], "aws_secret_access_key": ENV["b2MaintainKey"]}
WORKSPACES = ("crm", "exception", "entities", "sharing", "assistants", "leaks", "workscouncil", "suppliers", "lakehouse",
              "teams", "formats", "dataproducts", "examples")
# Each site's catalogs keep their files under their own prefix (chart: objectStorage.catalogPrefix).
PREFIX = ENV.get("b2CatalogPrefix", "")
WAREHOUSE, LAKE_FOLDER, DUCKLAKE_FOLDER = "lakehouse", f"{PREFIX}iceberg-warehouse", f"{PREFIX}ducklake-files"

s3 = boto3.client("s3", endpoint_url=S3, region_name=REGION, **ADMIN)


# ── object storage ──────────────────────────────────────────────────────────
def bucket(name: str) -> None:
    """An empty folder of the bucket: what a source with this prefix reads. The reader key reads the whole bucket."""
    for page in s3.get_paginator("list_objects_v2").paginate(Bucket=BUCKET, Prefix=f"{name}/"):
        for item in page.get("Contents", []):
            s3.delete_object(Bucket=BUCKET, Key=item["Key"])


def put(name: str, path: str, body: bytes) -> None:
    s3.put_object(Bucket=BUCKET, Key=f"{name}/{path}", Body=body)


def put_table(name: str, path: str, write: Any) -> None:
    """Delta and Lance commit with a conditional PUT, which B2 does not have (501). The table is
    written to a local folder and its files uploaded as they are: one writer, nothing to race."""
    with tempfile.TemporaryDirectory() as local:
        write(local)
        for file in sorted(pathlib.Path(local).rglob("*")):
            if file.is_file():
                put(name, f"{path}/{file.relative_to(local).as_posix()}", file.read_bytes())


def parquet(rows: list[dict[str, Any]]) -> bytes:
    out = io.BytesIO()
    pq.write_table(pa.Table.from_pylist(rows), out, compression="zstd")
    return out.getvalue()


def other_format(name: str, path: str, rows: list[dict[str, Any]]) -> None:
    kind = path.rpartition(".")[2]
    content = pa.Table.from_pylist(rows)
    out = io.BytesIO()
    if kind == "lance":
        import lance
        put_table(name, path, lambda local: lance.write_dataset(content, local, mode="overwrite"))
        return
    if kind == "csv":
        out.write(documents.table(rows))
    elif kind == "jsonl":
        out.write("".join(json.dumps(r, default=str) + "\n" for r in rows).encode())
    elif kind == "orc":
        from pyarrow import orc
        orc.write_table(content, out)
    elif kind == "arrow":
        with pa.ipc.new_file(out, content.schema) as writer:
            writer.write_table(content)
    elif kind == "avro":
        import fastavro
        kinds = {str: "string", int: "long", float: "double", bool: "boolean"}
        fastavro.writer(out, {"type": "record", "name": path.rpartition("/")[2][:-5], "fields": [
            {"name": k, "type": kinds[type(v)]} for k, v in rows[0].items()]}, rows)
    put(name, path, out.getvalue())


# ── databases ───────────────────────────────────────────────────────────────
def connect(database: str) -> Any:
    conn = psycopg2.connect(host=PG, user="postgres", password=ENV["postgresAdmin"], dbname=database)
    conn.autocommit = True
    return conn


def make_database(name: str) -> None:
    with connect("postgres").cursor() as cur:
        cur.execute("SELECT 1 FROM pg_roles WHERE rolname = 'classifyre_reader'")
        if not cur.fetchone():
            cur.execute("CREATE ROLE classifyre_reader LOGIN PASSWORD %s", (ENV["postgresReader"],))
        cur.execute("SELECT 1 FROM pg_database WHERE datname = %s", (name,))
        if not cur.fetchone():
            cur.execute(f"CREATE DATABASE {name}")
            cur.execute(f"REVOKE ALL ON DATABASE {name} FROM PUBLIC")
        cur.execute(f"GRANT CONNECT ON DATABASE {name} TO classifyre_reader")


def postgres(name: str, schemas: dict[str, Any]) -> None:
    make_database(name)
    with connect(name).cursor() as cur:
        cur.execute("DROP SCHEMA IF EXISTS public CASCADE")
        for schema, tables in schemas.items():
            cur.execute(f"DROP SCHEMA IF EXISTS {schema} CASCADE; CREATE SCHEMA {schema}")
            for table, (columns, rows) in tables.items():
                cur.execute(f"CREATE TABLE {schema}.{table} ({columns})")
                names = list(rows[0])
                psycopg2.extras.execute_values(
                    cur, f"INSERT INTO {schema}.{table} ({', '.join(names)}) VALUES %s",
                    [tuple(r[n] for n in names) for r in rows])
                print(f"postgres  {name}.{schema}.{table}: {len(rows)}")
            cur.execute(f"GRANT USAGE ON SCHEMA {schema} TO classifyre_reader")
            cur.execute(f"GRANT SELECT ON ALL TABLES IN SCHEMA {schema} TO classifyre_reader")
        cur.execute("ANALYZE")


# ── lakehouse catalogs ──────────────────────────────────────────────────────
_CATALOG: Any = None


def iceberg_catalog() -> Any:
    global _CATALOG
    if _CATALOG is None:
        from pyiceberg.catalog import load_catalog
        api = f"{ICEBERG}/management/v1"
        requests.post(f"{api}/bootstrap", json={"accept-terms-of-use": True, "is-operator": True}, timeout=30)
        found = requests.get(f"{api}/warehouse", timeout=30).json()["warehouses"]
        if WAREHOUSE not in {w["name"] for w in found}:
            answer = requests.post(f"{api}/warehouse", timeout=30, json={
                "warehouse-name": WAREHOUSE, "project-id": "00000000-0000-0000-0000-000000000000",
                "storage-profile": {"type": "s3", "bucket": BUCKET, "key-prefix": LAKE_FOLDER, "endpoint": S3,
                                    "region": REGION, "path-style-access": True, "flavor": "s3-compat",
                                    "sts-enabled": False},
                "storage-credential": {"type": "s3", "credential-type": "access-key",
                                       "aws-access-key-id": ADMIN["aws_access_key_id"],
                                       "aws-secret-access-key": ADMIN["aws_secret_access_key"]}})
            answer.raise_for_status()
        _CATALOG = load_catalog("showcase", type="rest", uri=f"{ICEBERG}/catalog", warehouse=WAREHOUSE, **{
            "s3.endpoint": S3, "s3.region": REGION, "s3.access-key-id": ADMIN["aws_access_key_id"],
            "s3.secret-access-key": ADMIN["aws_secret_access_key"]})
    return _CATALOG


def iceberg(namespace: str, tables: dict[str, list[dict[str, Any]]]) -> None:
    from pyiceberg.exceptions import NoSuchTableError
    catalog = iceberg_catalog()
    catalog.create_namespace_if_not_exists(namespace)
    for table, rows in tables.items():
        try:
            catalog.purge_table(f"{namespace}.{table}")
        except NoSuchTableError:
            pass
        content = pa.Table.from_pylist(rows)
        catalog.create_table(f"{namespace}.{table}", schema=content.schema).append(content)
        print(f"iceberg   {namespace}.{table}: {len(rows)}")


def ducklake(name: str, tables: dict[str, list[dict[str, Any]]]) -> None:
    """``schema``, or ``catalog.schema`` for a lake of its own: its database and its folder in the bucket."""
    import duckdb
    catalog, _, schema = name.rpartition(".")
    folder = f"{PREFIX}{catalog.replace('_', '-')}-files" if catalog else DUCKLAKE_FOLDER
    catalog = catalog or "ducklake"
    make_database(catalog)
    bucket(folder)
    with connect(catalog).cursor() as cur:
        cur.execute("DROP SCHEMA IF EXISTS public CASCADE; CREATE SCHEMA public")
    db = duckdb.connect()
    db.execute("INSTALL ducklake; INSTALL postgres; INSTALL httpfs; LOAD httpfs")
    db.execute(f"CREATE SECRET (TYPE s3, KEY_ID '{ADMIN['aws_access_key_id']}', SECRET '{ADMIN['aws_secret_access_key']}', "
               f"ENDPOINT '{S3.removeprefix('https://')}', URL_STYLE 'path', REGION '{REGION}')")
    db.execute(f"ATTACH 'ducklake:postgres:dbname={catalog} host={PG} user=postgres password={ENV['postgresAdmin']}' "
               f"AS lake (DATA_PATH 's3://{BUCKET}/{folder}/')")
    db.execute(f"CREATE SCHEMA lake.{schema}")
    for table, rows in tables.items():
        content = pa.Table.from_pylist(rows)
        db.execute(f"CREATE TABLE lake.{schema}.{table} AS SELECT * FROM content")
        print(f"ducklake  {schema}.{table}: {len(rows)}")
    db.close()
    with connect(catalog).cursor() as cur:
        cur.execute("GRANT USAGE ON SCHEMA public TO classifyre_reader; "
                    "GRANT SELECT ON ALL TABLES IN SCHEMA public TO classifyre_reader")


def azure(container: str, files: dict[str, list[dict[str, Any]]]) -> None:
    from azure.core.exceptions import ResourceExistsError
    from azure.storage.blob import BlobServiceClient
    service = BlobServiceClient.from_connection_string(
        f"DefaultEndpointsProtocol=http;AccountName=showcase;AccountKey={ENV['azureAccountKey']};"
        f"BlobEndpoint=http://azure.{NS}.svc:10000/showcase;")
    try:
        service.create_container(container)
    except ResourceExistsError:
        pass
    for path, rows in files.items():
        service.get_blob_client(container, path).upload_blob(
            parquet(rows) if path.endswith(".parquet") else documents.table(rows), overwrite=True)
        print(f"azure     {container}/{path}: {len(rows)}")


def load(workspace: str) -> None:
    import deltalake
    data = importlib.import_module(workspace).build()
    print(f"── {workspace}")
    for name in sorted({*data.get("delta", {}), *data.get("parquet", {}), *data.get("files", {}), *data.get("formats", {})}):
        bucket(name)
    for name, files in data.get("files", {}).items():
        for path, body in files.items():
            put(name, path, body)
        print(f"files     {name}: {len(files)}")
    for name, tables in data.get("parquet", {}).items():
        for path, rows in tables.items():
            put(name, path, parquet(rows))
            print(f"parquet   {name}/{path}: {len(rows)}")
    for name, tables in data.get("delta", {}).items():
        for path, rows in tables.items():
            put_table(name, path, lambda local, rows=rows: deltalake.write_deltalake(local, pa.Table.from_pylist(rows)))
            print(f"delta     {name}/{path}: {len(rows)}")
    for name, tables in data.get("formats", {}).items():
        for path, rows in tables.items():
            other_format(name, path, rows)
            print(f"file      {name}/{path}: {len(rows)}")
    for kind, write in (("postgres", postgres), ("iceberg", iceberg), ("ducklake", ducklake), ("azure", azure)):
        for name, content in data.get(kind, {}).items():
            write(name, content)
    for name, statements in data.get("after", {}).items():  # what a database team adds to its own tables
        with connect(name).cursor() as cur:
            for statement in statements:
                cur.execute(statement)
        print(f"postgres  {name}: {len(statements)} statements more")
    if "dbt" in data:  # models built on the tables just written, as the data team's pipeline would
        import dbt_run
        dbt_run.run(data["dbt"]["project"], data["dbt"]["database"], ["build"])


if __name__ == "__main__":
    started = dt.datetime.now()
    chosen = [a for a in sys.argv[1:] if not a.startswith("--")] or list(WORKSPACES)
    for workspace in chosen:
        load(workspace)
    print(f"done in {(dt.datetime.now() - started).seconds}s")
