"""A hidden column is gone from the table's view: the engine refuses every
clause that names it, not only the SELECT list.

A Data Product's query is described again as its team reads it, with the
restricted columns hidden (``readsRestricted: false``); a refusal here is
what makes the API refuse the port. These run the real engine on such a
view, clause by clause.
"""

from __future__ import annotations

import duckdb
import pytest

from src.query.masks import ColumnMask, masked_projection

COLUMNS = [("id", "INTEGER"), ("region", "VARCHAR"), ("svnr", "VARCHAR")]


def _engine() -> duckdb.DuckDBPyConnection:
    con = duckdb.connect()
    con.execute("CREATE SCHEMA raw")
    con.execute("CREATE TABLE raw.orders (id INTEGER, region VARCHAR, svnr VARCHAR)")
    con.execute("INSERT INTO raw.orders VALUES (1, 'north', '1234'), (2, 'south', '5678')")
    projection = masked_projection(COLUMNS, [ColumnMask("svnr", "hide")], "salt")
    assert projection == '"id", "region"'
    con.execute("CREATE SCHEMA erp")
    con.execute(f"CREATE VIEW erp.orders AS SELECT {projection} FROM raw.orders")
    return con


@pytest.mark.parametrize(
    "sql",
    [
        "SELECT svnr FROM erp.orders",
        "SELECT id FROM erp.orders WHERE svnr = '1234'",
        "SELECT region FROM erp.orders GROUP BY region HAVING COUNT(svnr) > 1",
        "SELECT id FROM erp.orders ORDER BY svnr",
        "SELECT id, ROW_NUMBER() OVER (PARTITION BY svnr) AS n FROM erp.orders",
        "SELECT COUNT(DISTINCT svnr) AS people FROM erp.orders",
        "WITH t AS (SELECT id, svnr FROM erp.orders) SELECT id FROM t WHERE svnr IS NOT NULL",
        "SELECT id, CASE WHEN svnr LIKE '1%' THEN 'a' ELSE 'b' END AS bucket FROM erp.orders",
        "SELECT a.id FROM erp.orders a JOIN erp.orders b ON a.svnr = b.svnr",
    ],
    ids=[
        "select",
        "where",
        "having",
        "order-by",
        "window",
        "count-distinct",
        "cte",
        "case",
        "join",
    ],
)
def test_a_hidden_column_is_refused_in_every_clause(sql: str) -> None:
    con = _engine()
    with pytest.raises(duckdb.BinderException):
        con.execute(sql).fetchall()


def test_the_other_columns_still_read() -> None:
    con = _engine()
    rows = con.execute("SELECT region, COUNT(*) FROM erp.orders GROUP BY region ORDER BY region")
    assert rows.fetchall() == [("north", 1), ("south", 1)]
