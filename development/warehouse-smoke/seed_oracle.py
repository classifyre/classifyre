"""Seed the lab's Oracle (compose.warehouses.yaml): two schemas and a login
that may only read them. Safe to rerun; every record is invented."""

from __future__ import annotations

import time

import oracledb

DSN = "localhost:15210/FREEPDB1"
READER = ("LAB_READER", "Lab-oracle-Reader-1")

TABLES = [
    # Every type a query has to read, with the edges of each.
    """CREATE TABLE SHOP.CUSTOMERS (
        ID NUMBER(10) PRIMARY KEY, NAME VARCHAR2(80), EMAIL VARCHAR2(120), REGION CHAR(4),
        CITY NVARCHAR2(40), BALANCE NUMBER(38,10), SCORE NUMBER, RATIO BINARY_DOUBLE,
        BORN DATE, CREATED TIMESTAMP(9), SEEN TIMESTAMP(6) WITH TIME ZONE,
        NOTE CLOB, TOKEN RAW(16), "mixed Case" VARCHAR2(20))""",
    "CREATE TABLE SHOP.ORDERS (ID NUMBER(10) PRIMARY KEY, CUSTOMER_ID NUMBER(10), "
    "STATUS VARCHAR2(12), AMOUNT NUMBER(12,2), PLACED DATE)",
    "CREATE TABLE HR.EMPLOYEES (ID NUMBER(10) PRIMARY KEY, EMAIL VARCHAR2(120), SALARY NUMBER(10,2))",
]


def main() -> None:
    for attempt in range(60):
        try:
            conn = oracledb.connect(user="system", password="Lab-oracle-Admin-1", dsn=DSN)
            break
        except oracledb.Error:
            if attempt == 59:
                raise
            time.sleep(2)
    cur = conn.cursor()
    for user in ("SHOP", "HR", READER[0]):
        cur.execute("SELECT count(*) FROM all_users WHERE username = :1", [user])
        if cur.fetchone()[0]:
            cur.execute(f"DROP USER {user} CASCADE")
    for user in ("SHOP", "HR"):
        cur.execute(f"CREATE USER {user} NO AUTHENTICATION DEFAULT TABLESPACE USERS QUOTA UNLIMITED ON USERS")
    cur.execute(f'CREATE USER {READER[0]} IDENTIFIED BY "{READER[1]}"')
    cur.execute(f"GRANT CREATE SESSION TO {READER[0]}")
    for sql in TABLES:
        cur.execute(sql)
    cur.execute("""
        INSERT INTO SHOP.CUSTOMERS
        SELECT LEVEL, 'Customer ' || LEVEL, 'customer' || LEVEL || '@example.com',
               DECODE(MOD(LEVEL, 3), 0, 'EU', 1, 'eu', 'US'), N'Köln ' || LEVEL,
               1234567890123456789.0123456789 + LEVEL, LEVEL / 3, LEVEL / 7,
               DATE '1980-01-01' + LEVEL,
               TIMESTAMP '2026-01-01 10:00:00.123456789' + NUMTODSINTERVAL(LEVEL, 'SECOND'),
               TIMESTAMP '2026-01-01 10:00:00.5 +02:00' + NUMTODSINTERVAL(LEVEL, 'SECOND'),
               TO_CLOB('note ' || LEVEL), HEXTORAW('00FF'), 'm' || LEVEL
        FROM dual CONNECT BY LEVEL <= 600""")
    # The edges: the last date Oracle knows, dates before 1677, empty text.
    cur.execute("UPDATE SHOP.CUSTOMERS SET BORN = DATE '9999-12-31', "
                "CREATED = TIMESTAMP '9999-12-31 23:59:59.999999999' WHERE ID = 1")
    cur.execute("UPDATE SHOP.CUSTOMERS SET BORN = DATE '1500-02-28', "
                "CREATED = TIMESTAMP '1500-02-28 01:02:03', NAME = '' WHERE ID = 2")
    cur.execute("INSERT INTO SHOP.ORDERS SELECT LEVEL, MOD(LEVEL, 600) + 1, "
                "DECODE(MOD(LEVEL, 4), 0, 'open', 'shipped'), MOD(LEVEL, 9999) / 100, "
                "DATE '2026-01-01' + MOD(LEVEL, 300) + 0.5 FROM dual CONNECT BY LEVEL <= 500000")
    cur.execute("INSERT INTO HR.EMPLOYEES SELECT LEVEL, 'staff' || LEVEL || '@example.com', 1000 + LEVEL "
                "FROM dual CONNECT BY LEVEL <= 50")
    cur.execute("CREATE VIEW SHOP.OPEN_ORDERS AS SELECT * FROM SHOP.ORDERS WHERE STATUS = 'open'")
    for name in ("SHOP.CUSTOMERS", "SHOP.ORDERS", "SHOP.OPEN_ORDERS", "HR.EMPLOYEES"):
        cur.execute(f"GRANT SELECT ON {name} TO {READER[0]}")
    conn.commit()
    print("Oracle seeded: 600 customers, 500,000 orders, 50 employees")


if __name__ == "__main__":
    main()
