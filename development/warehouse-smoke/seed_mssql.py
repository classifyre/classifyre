"""Seed the lab's SQL Server: invented data and a login that can only read."""

from __future__ import annotations

import time

import pymssql

ADMIN = {"server": "127.0.0.1", "port": "14333", "user": "sa", "password": "Lab-mssql-Admin-1"}


def connect(database: str = "master") -> pymssql.Connection:
    for _ in range(60):
        try:
            return pymssql.connect(**ADMIN, database=database, autocommit=True, login_timeout=5)
        except pymssql.Error:
            time.sleep(2)
    raise SystemExit("SQL Server did not start")


def main() -> None:
    cur = connect().cursor()
    # SQL Server's usual collation: 'EU' = 'eu'. Row rules must not agree.
    cur.execute(
        "IF DB_ID('sales') IS NULL CREATE DATABASE sales COLLATE SQL_Latin1_General_CP1_CI_AS"
    )
    cur.execute(
        "IF SUSER_ID('lab_reader') IS NULL "
        "CREATE LOGIN lab_reader WITH PASSWORD = 'Lab-mssql-Reader-1', CHECK_POLICY = OFF"
    )
    cur = connect("sales").cursor()
    for table in ("customers", "orders"):
        cur.execute(f"IF OBJECT_ID('dbo.{table}') IS NOT NULL DROP TABLE dbo.{table}")
    cur.execute(
        "CREATE TABLE dbo.customers(id int NOT NULL PRIMARY KEY, region varchar(10) NOT NULL, "
        "name nvarchar(60) NOT NULL, email nvarchar(100) NOT NULL, "
        "valid_to datetime2(7) NOT NULL)"
    )
    regions = ("EU", "eu", "US")
    rows = [
        (
            i,
            regions[i % 3],
            f"Customer {i} Ünïcödé",
            f"customer{i}@example.com",
            # What a temporal table stores as "still current".
            "9999-12-31 23:59:59.9999999" if i % 2 else "2024-02-29 12:00:00.0000005",
        )
        for i in range(1, 601)
    ]
    cur.executemany("INSERT dbo.customers VALUES (%d, %s, %s, %s, %s)", rows)
    cur.execute(
        """SELECT TOP (500000)
             ISNULL(CAST(ROW_NUMBER() OVER (ORDER BY (SELECT NULL)) AS int), 0) AS id,
             CAST(ROW_NUMBER() OVER (ORDER BY (SELECT NULL)) % 600 + 1 AS int) AS customer_id,
             CAST(ROW_NUMBER() OVER (ORDER BY (SELECT NULL)) % 10000 / 100.0 AS decimal(15,2))
               AS amount,
             CAST('note ' + CAST(NEWID() AS varchar(40)) AS varchar(80)) AS note
           INTO dbo.orders FROM sys.all_columns a CROSS JOIN sys.all_columns b"""
    )
    cur.execute("ALTER TABLE dbo.orders ADD CONSTRAINT pk_orders PRIMARY KEY (id)")
    cur.execute("IF USER_ID('lab_reader') IS NULL CREATE USER lab_reader FOR LOGIN lab_reader")
    cur.execute("ALTER ROLE db_datareader ADD MEMBER lab_reader")
    cur.execute("ALTER ROLE db_denydatawriter ADD MEMBER lab_reader")
    print("seeded sales.dbo.customers (600) and sales.dbo.orders (500,000)")


if __name__ == "__main__":
    main()
