"""Writes every workspace's data into the side namespace. Runs in the cluster:

    development/showcase/seed.sh [workspace…] [--mssql]

Safe to rerun: each table, bucket and file this kit owns is written again.
SQL Server is skipped unless ``--mssql`` is given, because it only runs on demand.
"""

from __future__ import annotations

import datetime as dt
import hashlib
import importlib
import io
import json
import os
import sys
from typing import Any

import boto3
import psycopg2
import psycopg2.extras
import pyarrow as pa
import pyarrow.parquet as pq
import requests
from botocore.auth import SigV4Auth
from botocore.awsrequest import AWSRequest
from botocore.config import Config
from botocore.credentials import Credentials

import documents

ENV = os.environ
NS = ENV.get("SOURCES_NAMESPACE", "showcase-sources")
S3, ICEBERG, PG = f"http://s3.{NS}.svc:9000", f"http://iceberg.{NS}.svc:8181", f"postgres.{NS}.svc"
ADMIN = {"aws_access_key_id": ENV["s3AdminKey"], "aws_secret_access_key": ENV["s3AdminSecret"]}
READER = ENV["s3ReaderKey"]
WORKSPACES = ("crm", "exception", "entities", "sharing", "assistants", "leaks", "workscouncil", "suppliers", "lakehouse", "teams")
WAREHOUSE, LAKE_BUCKET, DUCKLAKE_BUCKET = "lakehouse", "iceberg-warehouse", "ducklake-files"

s3 = boto3.client("s3", endpoint_url=S3, region_name="us-east-1", config=Config(s3={"addressing_style": "path"}), **ADMIN)
DELTA = {"AWS_ENDPOINT_URL": S3, "AWS_ACCESS_KEY_ID": ADMIN["aws_access_key_id"], "AWS_REGION": "us-east-1",
         "AWS_SECRET_ACCESS_KEY": ADMIN["aws_secret_access_key"], "AWS_ALLOW_HTTP": "true", "aws_conditional_put": "etag"}


# ── S3 ──────────────────────────────────────────────────────────────────────
def s3_reader() -> None:
    """The read-only login Classifyre uses."""
    body = (f"<Account><Access>{READER}</Access><Secret>{ENV['s3ReaderSecret']}</Secret><Role>user</Role>"
            "<UserID>0</UserID><GroupID>0</GroupID></Account>")
    request = AWSRequest("PATCH", f"{S3}/create-user", data=body,
                         headers={"X-Amz-Content-Sha256": hashlib.sha256(body.encode()).hexdigest()})
    SigV4Auth(Credentials(ADMIN["aws_access_key_id"], ADMIN["aws_secret_access_key"]), "s3", "us-east-1").add_auth(request)
    answer = requests.patch(request.url, data=body, headers=dict(request.headers), timeout=30)
    if answer.status_code not in (200, 201, 409):
        sys.exit(f"creating the S3 reader: {answer.status_code} {answer.text[:200]}")


def bucket(name: str) -> None:
    """An empty bucket the reader may list and read."""
    if name not in {b["Name"] for b in s3.list_buckets()["Buckets"]}:
        s3.create_bucket(Bucket=name)
    for page in s3.get_paginator("list_objects_v2").paginate(Bucket=name):
        for item in page.get("Contents", []):
            s3.delete_object(Bucket=name, Key=item["Key"])
    s3.put_bucket_policy(Bucket=name, Policy=json.dumps({"Version": "2012-10-17", "Statement": [{
        "Effect": "Allow", "Principal": {"AWS": [READER]},
        "Action": ["s3:GetObject", "s3:ListBucket", "s3:GetBucketLocation"],
        "Resource": [f"arn:aws:s3:::{name}", f"arn:aws:s3:::{name}/*"]}]}))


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
        lance.write_dataset(content, f"s3://{name}/{path}", mode="overwrite", storage_options={
            "aws_endpoint": S3, "aws_region": "us-east-1", "allow_http": "true",
            **{k: v for k, v in ADMIN.items()}})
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
    s3.put_object(Bucket=name, Key=path, Body=out.getvalue())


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


def mssql(name: str, tables: dict[str, Any]) -> None:
    import pymssql
    conn = pymssql.connect(server=f"mssql.{NS}.svc", user="sa", password=ENV["mssqlAdmin"], autocommit=True, login_timeout=60)
    cur = conn.cursor()
    cur.execute(f"IF DB_ID('{name}') IS NULL CREATE DATABASE {name}")
    cur.execute(f"IF SUSER_ID('classifyre_reader') IS NULL CREATE LOGIN classifyre_reader WITH PASSWORD = "
                f"'{ENV['mssqlReader']}', CHECK_POLICY = OFF")
    cur.execute(f"USE {name}")
    for table in reversed(tables):
        cur.execute(f"DROP TABLE IF EXISTS dbo.{table}")
    for table, (columns, rows) in tables.items():
        cur.execute(f"CREATE TABLE dbo.{table} ({columns})")
        names = list(rows[0])
        cur.executemany(f"INSERT INTO dbo.{table} ({', '.join(names)}) VALUES ({', '.join(['%s'] * len(names))})",
                        [tuple(r[n] for n in names) for r in rows])
        print(f"mssql     {name}.dbo.{table}: {len(rows)}")
    cur.execute("IF USER_ID('classifyre_reader') IS NULL CREATE USER classifyre_reader FOR LOGIN classifyre_reader")
    cur.execute("ALTER ROLE db_datareader ADD MEMBER classifyre_reader; GRANT VIEW DEFINITION TO classifyre_reader")
    conn.close()


# ── lakehouse catalogs ──────────────────────────────────────────────────────
_CATALOG: Any = None


def iceberg_catalog() -> Any:
    global _CATALOG
    if _CATALOG is None:
        from pyiceberg.catalog import load_catalog
        if LAKE_BUCKET not in {b["Name"] for b in s3.list_buckets()["Buckets"]}:
            bucket(LAKE_BUCKET)
        api = f"{ICEBERG}/management/v1"
        requests.post(f"{api}/bootstrap", json={"accept-terms-of-use": True, "is-operator": True}, timeout=30)
        found = requests.get(f"{api}/warehouse", timeout=30).json()["warehouses"]
        if WAREHOUSE not in {w["name"] for w in found}:
            answer = requests.post(f"{api}/warehouse", timeout=30, json={
                "warehouse-name": WAREHOUSE, "project-id": "00000000-0000-0000-0000-000000000000",
                "storage-profile": {"type": "s3", "bucket": LAKE_BUCKET, "key-prefix": "tables", "endpoint": S3,
                                    "region": "us-east-1", "path-style-access": True, "flavor": "s3-compat",
                                    "sts-enabled": False},
                "storage-credential": {"type": "s3", "credential-type": "access-key",
                                       "aws-access-key-id": ADMIN["aws_access_key_id"],
                                       "aws-secret-access-key": ADMIN["aws_secret_access_key"]}})
            answer.raise_for_status()
        _CATALOG = load_catalog("showcase", type="rest", uri=f"{ICEBERG}/catalog", warehouse=WAREHOUSE, **{
            "s3.endpoint": S3, "s3.region": "us-east-1", "s3.access-key-id": ADMIN["aws_access_key_id"],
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


def ducklake(schema: str, tables: dict[str, list[dict[str, Any]]]) -> None:
    import duckdb
    make_database("ducklake")
    bucket(DUCKLAKE_BUCKET)
    with connect("ducklake").cursor() as cur:
        cur.execute("DROP SCHEMA IF EXISTS public CASCADE; CREATE SCHEMA public")
    db = duckdb.connect()
    db.execute("INSTALL ducklake; INSTALL postgres; INSTALL httpfs; LOAD httpfs")
    db.execute(f"CREATE SECRET (TYPE s3, KEY_ID '{ADMIN['aws_access_key_id']}', SECRET '{ADMIN['aws_secret_access_key']}', "
               f"ENDPOINT 's3.{NS}.svc:9000', URL_STYLE 'path', USE_SSL false, REGION 'us-east-1')")
    db.execute(f"ATTACH 'ducklake:postgres:dbname=ducklake host={PG} user=postgres password={ENV['postgresAdmin']}' "
               f"AS lake (DATA_PATH 's3://{DUCKLAKE_BUCKET}/')")
    db.execute(f"CREATE SCHEMA lake.{schema}")
    for table, rows in tables.items():
        content = pa.Table.from_pylist(rows)  # noqa: F841 - read by name below
        db.execute(f"CREATE TABLE lake.{schema}.{table} AS SELECT * FROM content")
        print(f"ducklake  {schema}.{table}: {len(rows)}")
    db.close()
    with connect("ducklake").cursor() as cur:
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


def load(workspace: str, with_mssql: bool) -> None:
    import deltalake
    data = importlib.import_module(workspace).build()
    print(f"── {workspace}")
    for name in sorted({*data.get("delta", {}), *data.get("parquet", {}), *data.get("files", {}), *data.get("formats", {})}):
        bucket(name)
    for name, files in data.get("files", {}).items():
        for path, body in files.items():
            s3.put_object(Bucket=name, Key=path, Body=body)
        print(f"files     {name}: {len(files)}")
    for name, tables in data.get("parquet", {}).items():
        for path, rows in tables.items():
            s3.put_object(Bucket=name, Key=path, Body=parquet(rows))
            print(f"parquet   {name}/{path}: {len(rows)}")
    for name, tables in data.get("delta", {}).items():
        for path, rows in tables.items():
            deltalake.write_deltalake(f"s3://{name}/{path}", pa.Table.from_pylist(rows), storage_options=DELTA)
            print(f"delta     {name}/{path}: {len(rows)}")
    for name, tables in data.get("formats", {}).items():
        for path, rows in tables.items():
            other_format(name, path, rows)
            print(f"file      {name}/{path}: {len(rows)}")
    for kind, write in (("postgres", postgres), ("iceberg", iceberg), ("ducklake", ducklake), ("azure", azure)):
        for name, content in data.get(kind, {}).items():
            write(name, content)
    if with_mssql:
        for name, content in data.get("mssql", {}).items():
            mssql(name, content)


if __name__ == "__main__":
    started = dt.datetime.now()
    chosen = [a for a in sys.argv[1:] if not a.startswith("--")] or list(WORKSPACES)
    s3_reader()
    for workspace in chosen:
        load(workspace, "--mssql" in sys.argv)
    print(f"done in {(dt.datetime.now() - started).seconds}s")
