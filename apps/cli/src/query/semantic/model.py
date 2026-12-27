"""The metrics of one Data Product, as the API sends them with a question.

The API sends its own JSON (docs/prd/semantic_layer/01 §4), not Ossie: the
tables with their keys, the links between them, the metrics and what is asked.
This module reads it, writes the SQL of a simple calculation, and finds out
which columns a calculation uses and as what, by parsing it. Nothing here is
trusted with access: the SQL that comes out goes through the gate.
"""

from __future__ import annotations

import datetime as dt
import re
from collections.abc import Iterator
from dataclasses import dataclass, field
from decimal import Decimal, InvalidOperation
from typing import Any, Literal

import sqlglot
from sqlglot import exp

from ..gate import QueryRefusedError
from ._ossie.expander import Sql

#: What a column is to a calculation or a question (02 §3).
Role = Literal["key", "link", "amount", "counted", "distinct", "condition", "filter", "group"]

AGGREGATIONS = ("sum", "avg", "min", "max", "count_rows", "count_distinct")
_AGGREGATES: dict[str, type[exp.AggFunc]] = {
    "sum": exp.Sum,
    "avg": exp.Avg,
    "min": exp.Min,
    "max": exp.Max,
}
GRAINS = ("day", "week", "month", "quarter", "year")
COMPARISONS: dict[str, type[exp.Binary]] = {
    "gt": exp.GT,
    "gte": exp.GTE,
    "lt": exp.LT,
    "lte": exp.LTE,
}
LISTS = ("in", "not_in")
EMPTY = ("is_null", "is_not_null")

MAX_TABLES = 12
MAX_METRICS_ASKED = 20
MAX_GROUPS = 10
MAX_FILTERS = 20
MAX_VALUES = 1_000
MAX_FORMULA = 4_000

_INTEGERS = frozenset(
    "TINYINT SMALLINT INTEGER INT BIGINT HUGEINT "
    "UTINYINT USMALLINT UINTEGER UBIGINT UHUGEINT".split()
)
_NUMBERS = re.compile(r"^(DECIMAL|NUMERIC)(\(|$)")
_FLOATS = frozenset({"FLOAT", "REAL", "DOUBLE"})
_MOMENTS = re.compile(r"^(TIMESTAMP|DATETIME)")


#: Parts of DuckDB's SQL that name columns in ways the mask check cannot follow,
#: or that make no sense in a calculation.
_UNSUPPORTED = (
    exp.Columns,
    exp.PositionalColumn,
    exp.Lambda,
    exp.Dot,
    exp.Parameter,
    exp.Placeholder,
    exp.SessionParameter,
)


class MetricError(QueryRefusedError):
    """A question about metrics that gets no number, and why.

    ``details`` holds names the web needs for its own sentence in the reader's
    language. Never put the name of a column the reader may not see in it.
    """

    def __init__(self, code: str, message: str, **details: Any) -> None:
        super().__init__(message, code)
        self.details: dict[str, Any] = details


def not_understood(message: str) -> MetricError:
    return MetricError("metric_invalid", message)


@dataclass(frozen=True)
class Column:
    name: str
    #: As DuckDB describes it; empty when the catalog does not know.
    type: str

    @property
    def family(self) -> str:
        """``integer``, ``number``, ``float``, ``date``, ``timestamp``,
        ``boolean`` or ``other``. What is not known to be plain is ``other``,
        which the mask check treats as text."""
        name = self.type.strip().upper()
        if name in _INTEGERS:
            return "integer"
        if _NUMBERS.match(name) and name.count("(") <= 1 and not name.endswith("]"):
            return "number"
        if name in _FLOATS:
            return "float"
        if name == "DATE":
            return "date"
        if _MOMENTS.match(name) and not name.endswith("]"):
            return "timestamp"
        if name in ("BOOLEAN", "BOOL"):
            return "boolean"
        return "other"


@dataclass(frozen=True)
class Table:
    """An output port: the only thing a metric reads (rule R1)."""

    name: str
    #: ``products.<slug>.<port>``
    sql_name: tuple[str, str, str]
    columns: tuple[Column, ...]
    key: tuple[str, ...]
    #: The key stays unique after trimming and lower-casing (01 §3).
    key_hash_safe: bool

    def column(self, name: str) -> Column | None:
        lowered = name.lower()
        return next(
            (c for c in self.columns if c.name == name),
            next((c for c in self.columns if c.name.lower() == lowered), None),
        )


@dataclass(frozen=True)
class Link:
    source: str
    target: str
    source_columns: tuple[str, ...]
    target_columns: tuple[str, ...]
    one_to_one: bool
    #: Hashing both sides matches the same rows (01 §3).
    hash_safe: bool


@dataclass(frozen=True)
class Condition:
    column: str
    op: str
    values: tuple[Any, ...] = ()


@dataclass(frozen=True)
class Metric:
    name: str
    label: str
    #: None for a metric over several tables.
    table: str | None
    sql: str

    @property
    def reference(self) -> str:
        return f"{self.table}.{self.name}" if self.table else self.name


@dataclass(frozen=True)
class Use:
    """One column, and what a metric or question does with it."""

    table: str
    column: str
    role: Role
    #: The metric that uses it; None for the question itself.
    metric: str | None = None


@dataclass(frozen=True)
class Group:
    table: str
    column: str
    grain: str | None


@dataclass(frozen=True)
class Order:
    name: str
    descending: bool


@dataclass(frozen=True)
class Question:
    metrics: tuple[str, ...]
    group_by: tuple[Group, ...]
    #: (table, condition)
    filters: tuple[tuple[str, Condition], ...]
    order_by: tuple[Order, ...]
    limit: int | None


@dataclass
class Model:
    tables: dict[str, Table]
    links: tuple[Link, ...]
    metrics: dict[str, Metric]
    #: Name what is wrong in a formula: only for the people who edit it.
    explain: bool = False
    _parsed: dict[str, exp.Expr] = field(default_factory=dict)

    def table(self, name: str) -> Table:
        found = self.tables.get(name.lower())
        if found is None:
            raise MetricError(
                "metric_not_found", f"There is no table called {name} here.", name=name
            )
        return found

    def metric(self, reference: str) -> Metric:
        found = self.metrics.get(reference.lower())
        if found is None:
            raise MetricError(
                "metric_not_found",
                f"There is no metric or column called {reference}.",
                name=reference,
            )
        return found

    def column(self, reference: str) -> tuple[Table, Column]:
        """``table.column`` as the caller wrote it. A column name may hold a
        dot; a table's (a port's) cannot."""
        name, dot, column = reference.partition(".")
        table = self.tables.get(name.lower()) if dot else None
        found = table.column(column) if table else None
        if table is None or found is None:
            raise MetricError(
                "metric_not_found",
                f"There is no metric or column called {reference}.",
                name=reference,
            )
        return table, found

    # ── calculations ───────────────────────────────────────────────────

    def tree(self, metric: Metric) -> exp.Expr:
        """A calculation, parsed and checked: plain aggregates over columns of
        its tables, or of other metrics through ``AGG``."""
        cached = self._parsed.get(metric.reference.lower())
        if cached is not None:
            return cached
        tree = self._parse(metric)
        for node in tree.walk():
            if isinstance(node, exp.Query):
                raise self._formula(metric, "a query inside a calculation is not supported")
            if isinstance(node, exp.Window):
                raise self._formula(metric, "window functions are not supported")
            if isinstance(node, exp.Star) and not (
                isinstance(node.parent, exp.Count) and not node.args.get("except_")
            ):
                raise self._formula(metric, "* can only be used as COUNT(*)")
            if isinstance(node, exp.Filter) and isinstance(node.this, exp.Agg):
                raise self._formula(metric, "AGG takes no FILTER")
            if isinstance(node, _UNSUPPORTED):
                raise self._formula(metric, f"{node.sql(dialect=Sql)} is not supported")
        for column in list(tree.find_all(exp.Column)):
            self._place(metric, column)
        aggregates = list(tree.find_all(exp.AggFunc))
        if not aggregates:
            raise self._formula(metric, "it has no aggregate, such as SUM or COUNT")
        for node in aggregates:
            if node.find_ancestor(exp.AggFunc) or node.find_ancestor(exp.Where):
                raise self._formula(metric, "an aggregate cannot stand inside another")
        for column in tree.find_all(exp.Column):
            if not column.find_ancestor(exp.AggFunc, exp.Filter):
                raise self._formula(metric, f"{column.name} stands outside every aggregate")
        if not metric.table and any(
            isinstance(node, exp.Count) and isinstance(node.this, exp.Star) for node in tree.walk()
        ):
            raise self._formula(
                metric, "COUNT(*) does not say which table to count: count a key column"
            )
        self._parsed[metric.reference.lower()] = tree
        return tree

    def _parse(self, metric: Metric) -> exp.Expr:
        if len(metric.sql) > MAX_FORMULA:
            raise self._formula(metric, f"it is longer than {MAX_FORMULA:,} characters")
        try:
            statements = [s for s in sqlglot.parse(metric.sql, read=Sql) if s is not None]
        except (sqlglot.errors.SqlglotError, ValueError, RecursionError) as exc:
            raise self._formula(metric, _first_line(exc)) from None
        if len(statements) != 1 or isinstance(statements[0], (exp.Alias, exp.Command)):
            raise self._formula(metric, "it has to be one expression, such as SUM(amount)")
        tree = statements[0]
        for node in tree.walk():
            node.pop_comments()
        return tree

    def _place(self, metric: Metric, column: exp.Column) -> None:
        """Check one column name of a formula and write it as the model spells
        it: alone in a metric of one table, ``table.column`` in the others."""
        written = column.sql(dialect=Sql)
        if column.args.get("db") or column.args.get("catalog"):
            raise self._formula(metric, f"{written} is not a column", column=written)
        qualifier = str(column.table or "")
        if not qualifier and not metric.table:
            raise self._formula(
                metric,
                f"write {written} with its table, as in table.{column.name}",
                column=written,
            )
        name = qualifier or str(metric.table)
        table = self.tables.get(name.lower())
        if table is None or (metric.table and name.lower() != metric.table.lower()):
            raise self._formula(
                metric,
                f"{written} is not a column of {metric.table or 'a table of this Data Product'}",
                column=written,
            )
        if isinstance(column.parent, exp.Agg):
            inner = self.metrics.get(f"{table.name}.{column.name}".lower())
            if inner is None:
                raise self._formula(metric, f"there is no metric {written}", column=written)
            spelled = inner.name
        else:
            found = table.column(str(column.name))
            if found is None:
                raise self._formula(metric, f"there is no column {written}", column=written)
            spelled = found.name
        column.set("this", identifier(spelled))
        column.set("table", None if metric.table else identifier(table.name))

    def _formula(self, metric: Metric, problem: str, **details: Any) -> MetricError:
        if self.explain:
            return MetricError(
                "metric_formula",
                f"The calculation of {metric.label} does not work: {problem}.",
                metric=metric.reference,
                label=metric.label,
                problem=problem,
                **details,
            )
        # Never what is wrong: the calculation may name columns this person
        # does not see (rule R5).
        return MetricError(
            "metric_broken",
            f"{metric.label} cannot be calculated: its calculation has to be repaired.",
            metric=metric.reference,
            label=metric.label,
        )

    def referenced(self, metric: Metric) -> list[Metric]:
        """The metrics a formula reads through ``AGG``."""
        out: list[Metric] = []
        for call in self.tree(metric).find_all(exp.Agg):
            column = call.this
            if not isinstance(column, exp.Column):
                raise self._formula(metric, "AGG takes the name of a metric")
            name = str(column.table or metric.table)
            out.append(self.metric(f"{name}.{column.name}"))
        return out

    def inlined(self, metric: Metric) -> exp.Expr:
        """A calculation with the metrics of its own table written out. Only
        a metric over several tables keeps ``AGG``, which says where each half
        is counted."""
        tree = self.tree(metric).copy()
        if metric.table is None:
            return tree
        for call in list(tree.find_all(exp.Agg)):
            inner = exp.Paren(this=self.inlined(self.metric(f"{metric.table}.{call.this.name}")))
            if call is tree:
                return inner
            call.replace(inner)
        return tree

    def with_references(self, metric: Metric) -> list[Metric]:
        """``metric`` and every metric it reads, each once; a circle is refused."""
        done: dict[str, Metric] = {}

        def visit(current: Metric, path: tuple[str, ...]) -> None:
            key = current.reference.lower()
            if key in path:
                raise self._formula(metric, "it reads itself through another metric")
            if key in done:
                return
            for inner in self.referenced(current):
                visit(inner, (*path, key))
            done[key] = current

        visit(metric, ())
        return list(done.values())

    def uses(self, metric: Metric) -> list[Use]:
        """The columns ``metric`` reads, its own and those of the metrics it
        is built from, and as what."""
        out: dict[Use, None] = {}
        for part in self.with_references(metric):
            for column in self.tree(part).find_all(exp.Column):
                if isinstance(column.parent, exp.Agg):
                    continue
                table = self.table(str(column.table or part.table))
                found = table.column(str(column.name))
                if found is None:  # pragma: no cover - _place checked it
                    raise self._formula(metric, "a column is gone")
                use = Use(table.name, found.name, _role(column), metric.reference)
                out[use] = None
        return list(out)

    def homes(self, metric: Metric) -> list[Table]:
        """The tables a metric starts from: one per aggregate it is made of."""
        out: dict[str, Table] = {}
        for part in self.with_references(metric):
            if part.table:
                table = self.table(part.table)
                out[table.name] = table
                continue
            for column in self.tree(part).find_all(exp.Column):
                table = self.table(str(column.table))
                out[table.name] = table
        return list(out.values())


def _role(column: exp.Column) -> Role:
    """What a formula does with a column. Only a column counted as it is
    counts as counted; inside any other expression its value matters."""
    node: exp.Expr = column
    parent = node.parent
    where = column.find_ancestor(exp.Where, exp.Filter)
    if isinstance(where, exp.Where):
        return "condition"
    if isinstance(parent, exp.Count):
        return "counted" if not parent.expressions else "amount"
    if isinstance(parent, exp.Distinct) and isinstance(parent.parent, exp.Count):
        return "distinct"
    return "amount"


# ── writing SQL ────────────────────────────────────────────────────────


def identifier(name: str) -> exp.Identifier:
    """A name as SQL writes it: quoted unless it is a plain, free word."""
    plain = re.fullmatch(r"[A-Za-z_][A-Za-z0-9_]*", name) is not None
    quoted = not plain or name.lower() in Sql.Generator.RESERVED_KEYWORDS or _is_keyword(name)
    return exp.to_identifier(name, quoted=quoted)


def _is_keyword(name: str) -> bool:
    return name.upper() in Sql.Tokenizer.KEYWORDS


def literal(value: Any, column: Column) -> exp.Expr:
    """A value as a literal of the column's type, or a refusal: comparing with
    something the column cannot hold would answer another question."""
    if isinstance(value, bool):
        text = "true" if value else "false"
    elif isinstance(value, (int, float, str)):
        text = repr(value) if isinstance(value, float) else str(value)
    else:
        raise _bad_value(value, column)
    text = text.strip() if column.family != "other" else text
    try:
        if column.family in ("integer", "number", "float"):
            number = Decimal(text)
            if not number.is_finite():
                raise _bad_value(value, column)
            size = exp.Literal.number(format(abs(number), "f"))
            return exp.Neg(this=size) if number < 0 else size
        if column.family == "date":
            day = dt.date.fromisoformat(text)
            return exp.cast(exp.Literal.string(day.isoformat()), "DATE")
        if column.family == "timestamp":
            moment = dt.datetime.fromisoformat(text)
            return exp.cast(
                exp.Literal.string(moment.isoformat(sep=" ")),
                "TIMESTAMPTZ" if moment.tzinfo is not None else "TIMESTAMP",
            )
    except (InvalidOperation, ValueError):
        raise _bad_value(value, column) from None
    if column.family == "boolean":
        if text.lower() not in ("true", "false"):
            raise _bad_value(value, column)
        return exp.true() if text.lower() == "true" else exp.false()
    return exp.Literal.string(text)


def _bad_value(value: Any, column: Column) -> MetricError:
    return MetricError(
        "metric_invalid_value",
        f"{value!r} is not a value {column.name} can have.",
        value=str(value)[:100],
        column=column.name,
    )


def condition_sql(condition: Condition, column: Column, name: exp.Expr) -> exp.Expr:
    """``column op values`` over ``name``, the column as this SQL calls it.

    ``not_in`` leaves out empty values too, as a row filter does.
    """
    if condition.op in EMPTY:
        empty = exp.Is(this=name, expression=exp.null())
        return empty if condition.op == "is_null" else exp.Not(this=empty)
    if condition.op in COMPARISONS:
        if len(condition.values) != 1:
            raise not_understood(f"{condition.op} compares with one value.")
        return COMPARISONS[condition.op](this=name, expression=literal(condition.values[0], column))
    if condition.op in LISTS:
        if not condition.values:
            raise not_understood(f"{condition.op} needs at least one value.")
        values = [literal(v, column) for v in condition.values]
        listed = exp.In(this=name, expressions=values)
        if condition.op == "in":
            return listed
        filled = exp.Not(this=exp.Is(this=name.copy(), expression=exp.null()))
        both: exp.Expr = exp.and_(filled, exp.Not(this=listed))
        return both
    raise not_understood(f"There is no condition called {condition.op}.")


def simple_sql(calculation: dict[str, Any], table: Table) -> str:
    """The SQL of a calculation made of choices, not typed (01 §2)."""
    aggregation = calculation.get("aggregation")
    if aggregation not in AGGREGATIONS:
        raise not_understood(f"There is no aggregation called {aggregation}.")
    call: exp.Expr
    if aggregation == "count_rows":
        call = exp.Count(this=exp.Star())
    else:
        chosen = table.column(str(calculation.get("column") or ""))
        if chosen is None:
            raise MetricError(
                "metric_column_missing",
                "A column this metric needs is not in the table.",
            )
        name = exp.column(identifier(chosen.name))
        call = (
            exp.Count(this=exp.Distinct(expressions=[name]))
            if aggregation == "count_distinct"
            else _AGGREGATES[aggregation](this=name)
        )
    wheres: list[exp.Expr] = []
    for condition in _conditions(calculation.get("where")):
        column = table.column(condition.column)
        if column is None:
            raise MetricError(
                "metric_column_missing",
                "A column this metric needs is not in the table.",
            )
        wheres.append(condition_sql(condition, column, exp.column(identifier(column.name))))
    if wheres:
        call = exp.Filter(this=call, expression=exp.Where(this=exp.and_(*wheres)))
    return str(call.sql(dialect=Sql))


# ── reading the request ────────────────────────────────────────────────


def _list(value: Any, what: str, most: int) -> list[Any]:
    if value is None:
        return []
    if not isinstance(value, list):
        raise not_understood(f"{what} has to be a list.")
    if len(value) > most:
        raise not_understood(f"{what} can have at most {most:,} entries.")
    return value


def _text(value: Any, what: str) -> str:
    if not isinstance(value, str) or not value.strip():
        raise not_understood(f"{what} is missing.")
    return value


def _names(value: Any) -> tuple[str, ...]:
    return tuple(str(v) for v in value) if isinstance(value, list) else ()


def _condition(raw: Any) -> Condition:
    if not isinstance(raw, dict):
        raise not_understood("A condition has a column, an op and values.")
    op = raw.get("op")
    if op not in (*LISTS, *EMPTY, *COMPARISONS):
        raise not_understood(f"There is no condition called {op}.")
    values = tuple(_list(raw.get("values"), "values", MAX_VALUES))
    return Condition(_text(raw.get("column"), "The column of a condition"), str(op), values)


def _conditions(raw: Any) -> Iterator[Condition]:
    for entry in _list(raw, "where", MAX_FILTERS):
        yield _condition(entry)


def parse_model(data: Any) -> Model:
    """``metricQuery.model`` of a request."""
    if not isinstance(data, dict):
        raise not_understood("The metrics were not sent.")
    tables: dict[str, Table] = {}
    for raw in _list(data.get("tables"), "tables", MAX_TABLES):
        name = _text(raw.get("name"), "The name of a table")
        parts = _names(raw.get("sqlName"))
        if len(parts) != 3:
            raise not_understood(f"The table {name} has no SQL name.")
        tables[name.lower()] = Table(
            name=name,
            sql_name=(parts[0], parts[1], parts[2]),
            columns=tuple(
                Column(str(c.get("name")), str(c.get("type") or ""))
                for c in raw.get("columns") or []
                if isinstance(c, dict) and c.get("name")
            ),
            key=_names(raw.get("key")),
            key_hash_safe=raw.get("keyHashSafe") is True,
        )
    model = Model(tables=tables, links=(), metrics={}, explain=data.get("explain") is True)
    model.links = tuple(_link(model, raw) for raw in _list(data.get("links"), "links", 100))
    for raw in _list(data.get("metrics"), "metrics", 200):
        metric = _metric(model, raw)
        model.metrics[metric.reference.lower()] = metric
    return model


def _link(model: Model, raw: dict[str, Any]) -> Link:
    source = model.table(_text(raw.get("from"), "The table a link starts from"))
    target = model.table(_text(raw.get("to"), "The table a link leads to"))
    ends: list[tuple[str, ...]] = []
    for table, names in ((source, raw.get("fromColumns")), (target, raw.get("toColumns"))):
        found = [table.column(name) for name in _names(names)]
        ends.append(tuple(c.name for c in found if c is not None))
        if not found or len(ends[-1]) != len(found):
            raise MetricError(
                "metric_column_missing", "A column that links two tables is not there."
            )
    if len(ends[0]) != len(ends[1]):
        raise not_understood("A link needs as many columns on both sides.")
    one_to_one = raw.get("cardinality") == "one_to_one"
    checked = [(target, ends[1]), *([(source, ends[0])] if one_to_one else [])]
    for table, columns in checked:
        # Otherwise a row could be counted more than once.
        if {c.lower() for c in columns} != {c.lower() for c in table.key}:
            raise MetricError(
                "metric_link_not_key",
                f"The link from {source.name} to {target.name} does not lead to "
                f"the key of {table.name}.",
                source=source.name,
                target=target.name,
                table=table.name,
            )
    return Link(source.name, target.name, ends[0], ends[1], one_to_one, raw.get("hashSafe") is True)


def _metric(model: Model, raw: dict[str, Any]) -> Metric:
    name = _text(raw.get("name"), "The name of a metric")
    label = str(raw.get("label") or name)
    table = model.table(raw["table"]) if raw.get("table") else None
    calculation = raw.get("calculation")
    if not isinstance(calculation, dict):
        raise not_understood(f"{label} has no calculation.")
    if calculation.get("kind") == "simple":
        if table is None:
            raise not_understood(f"{label} needs a table.")
        sql = simple_sql(calculation, table)
    else:
        sql = _text(calculation.get("sql"), f"The formula of {label}")
    return Metric(name, label, table.name if table else None, sql)


def parse_question(model: Model, data: dict[str, Any]) -> Question:
    """What is asked: ``metrics``, ``groupBy``, ``filters``, ``orderBy``, ``limit``."""
    asked = _list(data.get("metrics"), "metrics", MAX_METRICS_ASKED)
    if not asked:
        raise not_understood("Ask for at least one metric.")
    metrics = tuple(
        dict.fromkeys(model.metric(_text(m, "The name of a metric")).reference for m in asked)
    )
    groups: list[Group] = []
    for raw in _list(data.get("groupBy"), "groupBy", MAX_GROUPS):
        if not isinstance(raw, dict):
            raise not_understood("groupBy has columns, each with an optional grain.")
        table, column = model.column(_text(raw.get("column"), "The column to group by"))
        grain = raw.get("grain")
        if grain is not None:
            if grain not in GRAINS:
                raise not_understood(f"There is no grain called {grain}.")
            if column.family not in ("date", "timestamp"):
                raise MetricError(
                    "metric_no_date",
                    f"{column.name} is not a date, so it has no {grain}.",
                    column=f"{table.name}.{column.name}",
                    grain=grain,
                )
        group = Group(table.name, column.name, grain)
        if group not in groups:
            groups.append(group)
    filters: list[tuple[str, Condition]] = []
    for raw in _list(data.get("filters"), "filters", MAX_FILTERS):
        condition = _condition(raw)
        table, column = model.column(condition.column)
        filters.append((table.name, Condition(column.name, condition.op, condition.values)))
    orders: list[Order] = []
    for raw in _list(data.get("orderBy"), "orderBy", MAX_GROUPS):
        if not isinstance(raw, dict) or raw.get("direction") not in ("asc", "desc", None):
            raise not_understood("orderBy has names, each with asc or desc.")
        orders.append(
            Order(_text(raw.get("name"), "The name to order by"), raw.get("direction") == "desc")
        )
    limit = data.get("limit")
    if limit is not None and (not isinstance(limit, int) or isinstance(limit, bool) or limit < 1):
        raise not_understood("limit is a number of rows, at least 1.")
    return Question(metrics, tuple(groups), tuple(filters), tuple(orders), limit)


def _first_line(exc: BaseException) -> str:
    text = re.sub(r"\x1b\[[0-9;]*m", "", str(exc)).strip().splitlines()
    return text[0].rstrip(".")[:200] if text else type(exc).__name__
