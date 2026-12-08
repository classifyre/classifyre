"""Seed the Tarnwick Outdoor demo tables into the lab's S3 bucket `tarnwick-share`.

Tarnwick Outdoor is an invented outdoor-gear retailer; every name, e-mail, phone
number and IBAN below is generated (e-mails at example.com, IBANs with a valid
checksum so detectors treat them as real-looking). Deterministic: same rows on
every run.

  s3://tarnwick-share/sales/customers   Delta, 2,400 rows, 3 data files
  s3://tarnwick-share/sales/orders      Delta, partitioned by region, ~360k rows

Run in the lab tools container (it sits on the k3d network):

  docker compose -f ../lakehouse-lab/compose.yaml --profile tools run --rm -T \
    -v "$PWD/seed:/ds" tools python /ds/tarnwick.py
"""

from __future__ import annotations

import datetime as dt
import os
import random
import shutil
from pathlib import Path

import boto3
import pyarrow as pa
from botocore.config import Config
from deltalake import write_deltalake

BUCKET = "tarnwick-share"
WORK = Path("/tmp/tarnwick")
rng = random.Random(20261208)

FIRST = [
    "Anna", "Lukas", "Mira", "Jonas", "Elena", "Felix", "Sofia", "Tobias", "Clara", "Niklas",
    "Hanna", "Matteo", "Leonie", "David", "Ida", "Samuel", "Greta", "Emil", "Nora", "Paul",
    "Olivia", "James", "Amelia", "Oliver", "Isla", "Harry", "Ava", "Jack", "Mia", "Noah",
]
LAST = [
    "Gruber", "Huber", "Wagner", "Pichler", "Moser", "Hofer", "Leitner", "Berger", "Fuchs",
    "Eder", "Novak", "Rossi", "Larsen", "Dubois", "Kowalski", "Svensson", "Brennan", "Walsh",
    "Turner", "Hughes", "Carter", "Bennett", "Murphy", "Foster", "Reyes", "Okafor", "Lindqvist",
]
# country -> (region, phone prefix, IBAN country or None)
COUNTRIES = {
    "AT": ("EU", "+43 660", "AT"),
    "DE": ("EU", "+49 151", "DE"),
    "IT": ("EU", "+39 320", "IT"),
    "NL": ("EU", "+31 6", "NL"),
    "GB": ("UK", "+44 7700", "GB"),
    "US": ("US", "+1 415", None),
}
WEIGHTS = [30, 25, 8, 7, 15, 15]
SKUS = [
    ("TW-TENT-2P", 249.0), ("TW-BOOT-GTX", 189.0), ("TW-JACKET-SHELL", 299.0),
    ("TW-PACK-38L", 139.0), ("TW-STOVE-MINI", 59.0), ("TW-POLE-CARBON", 119.0),
    ("TW-BAG-DOWN", 329.0), ("TW-LAMP-450", 49.0), ("TW-FLASK-1L", 29.0),
]


def iban(country: str) -> str:
    lengths = {"AT": 16, "DE": 18, "IT": 23, "NL": 14, "GB": 18}
    if country == "IT":
        bban = "X" + "".join(rng.choice("0123456789") for _ in range(10)) + "".join(
            rng.choice("0123456789") for _ in range(12)
        )
    elif country == "NL":
        bban = "ABNA" + "".join(rng.choice("0123456789") for _ in range(10))
    elif country == "GB":
        bban = "NWBK" + "".join(rng.choice("0123456789") for _ in range(14))
    else:
        bban = "".join(rng.choice("0123456789") for _ in range(lengths[country]))
    digits = "".join(str(int(c, 36)) for c in bban + country + "00")
    check = 98 - int(digits) % 97
    return f"{country}{check:02d}{bban}"


def customers() -> pa.Table:
    rows: dict[str, list] = {k: [] for k in (
        "customer_id", "full_name", "email", "phone", "iban", "country", "region", "signup_date",
    )}
    seen: set[str] = set()
    for n in range(1, 2401):
        first, last = rng.choice(FIRST), rng.choice(LAST)
        country = rng.choices(list(COUNTRIES), WEIGHTS)[0]
        region, prefix, iban_country = COUNTRIES[country]
        local = f"{first}.{last}".lower()
        email = f"{local}@example.com"
        k = 2
        while email in seen:
            email = f"{local}{k}@example.com"
            k += 1
        seen.add(email)
        rows["customer_id"].append(f"C-{n:05d}")
        rows["full_name"].append(f"{first} {last}")
        rows["email"].append(email)
        rows["phone"].append(f"{prefix} {rng.randint(100, 999)} {rng.randint(1000, 9999)}")
        rows["iban"].append(iban(iban_country) if iban_country else None)
        rows["country"].append(country)
        rows["region"].append(region)
        rows["signup_date"].append(dt.date(2021, 1, 1) + dt.timedelta(days=rng.randint(0, 1800)))
    return pa.table(rows)


def orders(cust: pa.Table) -> pa.Table:
    ids = cust.column("customer_id").to_pylist()
    regions = dict(zip(ids, cust.column("region").to_pylist(), strict=True))
    rows: dict[str, list] = {k: [] for k in (
        "order_id", "customer_id", "order_date", "sku", "quantity", "amount_eur", "region",
    )}
    for n in range(1, 360_001):
        cid = rng.choice(ids)
        sku, price = rng.choice(SKUS)
        qty = rng.choices([1, 2, 3], [80, 15, 5])[0]
        rows["order_id"].append(f"O-{n:07d}")
        rows["customer_id"].append(cid)
        rows["order_date"].append(dt.date(2024, 1, 1) + dt.timedelta(days=rng.randint(0, 700)))
        rows["sku"].append(sku)
        rows["quantity"].append(qty)
        rows["amount_eur"].append(round(price * qty * rng.uniform(0.85, 1.0), 2))
        rows["region"].append(regions[cid])
    return pa.table(rows)


def main() -> None:
    shutil.rmtree(WORK, ignore_errors=True)
    WORK.mkdir(parents=True)
    cust = customers()
    path = WORK / "sales" / "customers"
    for part in range(3):  # three commits, three data files
        write_deltalake(str(path), cust.slice(part * 800, 800), mode="append")
    write_deltalake(
        str(WORK / "sales" / "orders"), orders(cust), partition_by=["region"], mode="overwrite"
    )

    s3 = boto3.client(
        "s3", endpoint_url=os.environ["LAB_S3_ENDPOINT"],
        config=Config(s3={"addressing_style": "path"}),
    )
    try:
        s3.create_bucket(Bucket=BUCKET)
    except s3.exceptions.BucketAlreadyOwnedByYou:
        pass
    for page in s3.get_paginator("list_objects_v2").paginate(Bucket=BUCKET):
        for item in page.get("Contents", []):
            s3.delete_object(Bucket=BUCKET, Key=item["Key"])
    total = 0
    for file in sorted(WORK.rglob("*")):
        if file.is_file():
            key = str(file.relative_to(WORK))
            s3.upload_file(str(file), BUCKET, key)
            total += file.stat().st_size
            print(f"{file.stat().st_size:>10}  s3://{BUCKET}/{key}")
    print(f"uploaded {total / 1e6:.1f} MB; customers={cust.num_rows}")


if __name__ == "__main__":
    main()
