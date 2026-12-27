"""From a question about metrics to one SELECT over the output ports.

Apache Ossie's compiler (``_ossie``) does the hard part: one row per key, one
branch per table a metric starts from, never a row counted twice. Around it
stand the things people ask for and the Ossie query does not know (02 §4):
filters on several tables, by month, order and limit. All of that lives in
memory and is never exported.

The SQL that comes out is trusted no more than SQL somebody typed: the session
puts it through the gate, the masks and the row filters (rule R3).
"""

from __future__ import annotations

import json
import re
from dataclasses import dataclass, field
from functools import cached_property
from typing import Any

import sqlglot
from sqlglot import exp

from ._ossie.expander import Catalog, Sql, expand
from ._ossie.lowering import LoweringError, lower
from ._ossie.models import OssieSemanticModel
from .guard import Access, access_of, check
from .model import (
    Column,
    Group,
    Link,
    Metric,
    MetricError,
    Model,
    Question,
    Table,
    Use,
    condition_sql,
    identifier,
    not_understood,
    parse_model,
    parse_question,
)

#: What the model is called inside the compiler; no port can be named so.
_MODEL = "classifyre_metrics"


@dataclass(frozen=True)
class Output:
    """A column of the answer."""

    name: str
    kind: str
    #: ``customers.region`` or ``order_lines.net_revenue``.
    of: str
    grain: str | None = None

    def to_payload(self) -> dict[str, Any]:
        out: dict[str, Any] = {"name": self.name, "kind": self.kind, "of": self.of}
        if self.grain:
            out["grain"] = self.grain
        return out


@dataclass
class Compiled:
    sql: str
    columns: list[Output]
    notes: list[dict[str, Any]] = field(default_factory=list)
    #: For the owner's check: what each metric is made of.
    explained: list[dict[str, Any]] | None = None

    def to_payload(self) -> dict[str, Any]:
        """What the answer says besides its rows."""
        payload: dict[str, Any] = {
            "sql": self.sql,
            "columns": [c.to_payload() for c in self.columns],
            "notes": self.notes,
        }
        if self.explained is not None:
            payload["explained"] = self.explained
        return payload


def compile_question(data: dict[str, Any], tables: list[dict[str, Any]]) -> Compiled:
    """``metricQuery`` of a request, checked against the masks in its
    ``tables`` and compiled."""
    model = parse_model(data.get("model"))
    question = parse_question(model, data)
    return _Compiler(model, question, access_of(model, tables)).run()


class _Ways:
    """The links between tables, followed from many to one."""

    def __init__(self, model: Model) -> None:
        self.model = model
        self.steps: dict[str, list[tuple[str, Link]]] = {}
        for link in model.links:
            if link.source == link.target:
                continue
            self.steps.setdefault(link.source, []).append((link.target, link))
            if link.one_to_one:
                self.steps.setdefault(link.target, []).append((link.source, link))

    def path(self, start: str, end: str) -> list[Link] | None:
        """The one way from ``start`` to ``end``; None when there is none.
        Two ways are refused: they could give two answers."""
        found: list[list[tuple[str, Link]]] = []

        def walk(node: str, path: list[tuple[str, Link]], seen: frozenset[str]) -> None:
            if len(found) > 1:
                return
            if node == end:
                found.append(path)
                return
            for target, link in self.steps.get(node, []):
                if target not in seen:
                    walk(target, [*path, (target, link)], seen | {target})

        walk(start, [], frozenset({start}))
        if not found:
            return None
        if len(found) > 1:
            raise MetricError(
                "metric_ambiguous",
                f"Two ways lead from {start} to {end}. The owner has to remove one link.",
                source=start,
                target=end,
            )
        for table, _ in found[0][:-1]:
            # A table on the way that is reached twice is just as unclear.
            self.path(start, table)
        return [link for _, link in found[0]]


class _Compiler:
    def __init__(self, model: Model, question: Question, access: dict[str, Access]) -> None:
        self.model = model
        self.question = question
        self.access = access
        self.ways = _Ways(model)
        self.metrics: list[Metric] = [model.metric(m) for m in question.metrics]
        self.homes: list[Table] = []
        #: Tables the SQL reads, in the order they were found.
        self.tables: dict[str, Table] = {}
        self.links: dict[int, Link] = {}
        self.uses: dict[Use, None] = {}
        #: Links from a home to its filters' tables, per home.
        self.filter_ways: dict[str, list[Link]] = {}
        #: What tables, columns and metrics are called inside the compiler.
        self.internal: dict[tuple[str, str, str], str] = {}

    def run(self) -> Compiled:
        self._collect()
        check(self.model, self.access, self.uses, self.tables.values(), self.links.values())
        outputs = self._outputs()
        query = self._query(outputs)
        try:
            document = self._document()
            lowered = lower(document, json.dumps(query))
            # The compiler lists the measures it adds as comments.
            body = "\n".join(line for line in lowered.sql.splitlines() if not line.startswith("--"))
            sql = expand(body, Catalog(models={_MODEL: lowered.model}), generated=True)
        except MetricError:
            raise
        except LoweringError as exc:
            raise self._unsupported(exc.code, str(exc)) from None
        except (ValueError, KeyError, RecursionError, sqlglot.errors.SqlglotError) as exc:
            raise self._unsupported("", str(exc)) from None
        return Compiled(
            self._ordered(sql, outputs),
            outputs,
            self._notes(),
            [self._explain(m) for m in self.metrics] if self.model.explain else None,
        )

    def _explain(self, metric: Metric) -> dict[str, Any]:
        """The SQL of a metric and every column a reader needs for it, with
        the keys of the tables it starts from: the API tells from this who can
        use the metric, without asking the worker."""
        uses = [
            {"table": use.table, "column": use.column, "as": use.role}
            for use in self.model.uses(metric)
        ]
        uses += [
            {"table": home.name, "column": column, "as": "key"}
            for home in self.model.homes(metric)
            for column in home.key
        ]
        return {"metric": metric.reference, "sql": metric.sql, "uses": uses}

    def _unsupported(self, code: str, problem: str) -> MetricError:
        details: dict[str, Any] = {"ossie": code} if code else {}
        if self.model.explain:
            details["problem"] = problem.splitlines()[0][:300] if problem else ""
        return MetricError(
            "metric_unsupported",
            "This combination of metrics cannot be calculated" + (f" ({code})." if code else "."),
            **details,
        )

    # ── what is read ───────────────────────────────────────────────────

    def _collect(self) -> None:
        """Every table, column and link the answer needs, for the mask check."""
        homes: dict[str, Table] = {}
        for metric in self.metrics:
            for use in self.model.uses(metric):
                self.uses[use] = None
            for home in self.model.homes(metric):
                homes[home.name] = home
                self._way(home, home)
                for group in self.question.group_by:
                    self._reach(metric, home, group)
                for name, condition in self.question.filters:
                    table = self.model.table(name)
                    way = self.ways.path(home.name, table.name)
                    if way is None:
                        raise MetricError(
                            "metric_filter_not_connected",
                            f"The filter on {name}.{condition.column} does not reach "
                            f"{metric.label}.",
                            column=f"{name}.{condition.column}",
                            metric=metric.reference,
                            label=metric.label,
                        )
                    self._take(way)
                    self._way(home, table)
                    kept = self.filter_ways.setdefault(home.name, [])
                    kept += [link for link in way if link not in kept]
        for group in self.question.group_by:
            self.uses[Use(group.table, group.column, "group")] = None
        for name, condition in self.question.filters:
            self.uses[Use(name, condition.column, "filter")] = None
        self.homes = list(homes.values())

    def _reach(self, metric: Metric, home: Table, group: Group) -> None:
        way = self.ways.path(home.name, group.table)
        if way is None:
            raise MetricError(
                "metric_not_connected",
                f"{metric.label} cannot be split by {group.table}.{group.column}: "
                f"{home.name} has no link to {group.table}.",
                metric=metric.reference,
                label=metric.label,
                column=f"{group.table}.{group.column}",
                source=home.name,
                target=group.table,
            )
        self._take(way)
        self._way(home, self.model.table(group.table))

    def _way(self, *tables: Table) -> None:
        for table in tables:
            self.tables[table.name] = table

    def _take(self, links: list[Link]) -> None:
        for link in links:
            self.links[id(link)] = link
            self._way(self.model.table(link.source), self.model.table(link.target))

    # ── the model for this question ────────────────────────────────────

    def _inside(self, table: str, name: str = "", kind: str = "column") -> str:
        """What a table (without ``name``), a column or a metric is called
        inside the compiler: itself, unless SQL could read the word another
        way (``order``, ``unit price``) or a metric is called like a column."""
        key = (kind if name else "table", table.lower(), name.lower())
        found = self.internal.get(key)
        if found is None:
            word = name or table
            found = word
            taken = kind == "metric" and table and self.model.table(table).column(name)
            if taken or identifier(word).args.get("quoted"):
                found = f"n{len(self.internal) + 1}_" + re.sub(r"[^A-Za-z0-9]+", "_", word)
                while found.lower() in self._words:
                    found += "_"
            self.internal[key] = found
        return found

    @cached_property
    def _words(self) -> frozenset[str]:
        """Every name the model has: what is made up here must be none of them."""
        tables = self.model.tables.values()
        return frozenset(
            word.lower()
            for word in (
                *(table.name for table in tables),
                *(column.name for table in tables for column in table.columns),
                *(metric.name for metric in self.model.metrics.values()),
            )
        )

    def _document(self) -> OssieSemanticModel:
        """An Ossie model with only what this question needs. A column that is
        not used stays out, so the SQL never names it."""
        used: dict[str, dict[str, None]] = {name: {} for name in self.tables}
        for table in self.tables.values():
            used[table.name].update(dict.fromkeys(table.key))
        for use in self.uses:
            if use.role != "filter":
                used[use.table][use.column] = None
        for link in self.links.values():
            used[link.source].update(dict.fromkeys(link.source_columns))
            used[link.target].update(dict.fromkeys(link.target_columns))

        measures: dict[str, dict[str, Metric]] = {}
        combined: list[Metric] = []
        for metric in self.metrics:
            for part in self.model.with_references(metric):
                if part.table:
                    measures.setdefault(part.table, {})[part.name] = part
                elif part not in combined:
                    combined.append(part)

        datasets = []
        for table in self.tables.values():
            fields = [
                {
                    "name": self._inside(table.name, name),
                    "expression": {"sql": _name(name)},
                }
                for name in used[table.name]
            ]
            fields += [
                {
                    "name": self._grain_name(group),
                    "expression": {
                        "sql": f"DATE_TRUNC('{group.grain}', {_name(group.column)})",
                    },
                }
                for group in self.question.group_by
                if group.grain and group.table == table.name
            ]
            entry: dict[str, Any] = {
                "name": self._inside(table.name),
                "source": self._source(table),
                "primary_key": [self._inside(table.name, c) for c in table.key],
                "fields": fields,
            }
            own = measures.get(table.name)
            if own:
                entry["metrics"] = [self._measure(m) for m in own.values()]
            datasets.append(entry)
        document: dict[str, Any] = {"name": _MODEL, "datasets": datasets}
        relationships = [
            {
                "name": f"link_{index}",
                "from": self._inside(link.source),
                "to": self._inside(link.target),
                "from_columns": [self._inside(link.source, c) for c in link.source_columns],
                "to_columns": [self._inside(link.target, c) for c in link.target_columns],
                "cardinality": "OneToOne" if link.one_to_one else "ManyToOne",
            }
            for index, link in enumerate(self.links.values())
        ]
        if relationships:
            document["relationships"] = relationships
        if combined:
            document["metrics"] = [self._measure(m) for m in combined]
        return OssieSemanticModel.model_validate(document)

    def _measure(self, metric: Metric) -> dict[str, Any]:
        tree = self.model.inlined(metric)
        for column in tree.find_all(exp.Column):
            table = str(column.table or metric.table)
            kind = "metric" if isinstance(column.parent, exp.Agg) else "column"
            column.set("this", exp.to_identifier(self._inside(table, str(column.name), kind)))
            if column.table:
                column.set("table", exp.to_identifier(self._inside(table)))
        return {
            "name": self._inside(metric.table or "", metric.name, "metric"),
            "expression": {"sql": tree.sql(dialect=Sql)},
        }

    def _grain_name(self, group: Group) -> str:
        """A field for this question only, named so that no column is."""
        table = self.model.table(group.table)
        name = f"{self._inside(group.table, group.column)}_{group.grain}"
        while table.column(name) is not None:
            name += "_"
        return name

    def _source(self, table: Table) -> str:
        """The port, or, for a table a metric starts from, the rows of it that
        meet every filter.

        Filtering here instead of after the join is what makes filters on
        several tables possible. Links lead from many to one and the target's
        key is unique, so no row appears twice.
        """
        port = _port(table)
        starts_here = any(home.name == table.name for home in self.homes)
        if not self.question.filters or not starts_here:
            return str(port.sql(dialect=Sql))
        aliases = {table.name: "f0"}
        select = exp.select(exp.Column(this=exp.Star(), table=exp.to_identifier("f0"))).from_(
            exp.alias_(port, "f0", table=True)
        )
        pending = list(self.filter_ways.get(table.name, []))
        while pending:
            link = next(
                (x for x in pending if (x.source in aliases) != (x.target in aliases)), None
            )
            if link is None:
                break
            pending.remove(link)
            far = link.target if link.source in aliases else link.source
            aliases[far] = f"f{len(aliases)}"
            pairs = zip(link.source_columns, link.target_columns, strict=True)
            on = exp.and_(
                *[
                    exp.EQ(
                        this=exp.column(identifier(a), aliases[link.source]),
                        expression=exp.column(identifier(b), aliases[link.target]),
                    )
                    for a, b in pairs
                ]
            )
            select = select.join(
                exp.alias_(_port(self.model.table(far)), aliases[far], table=True),
                on=on,
                join_type="LEFT",
            )
        for name, condition in self.question.filters:
            column = self._column(name, condition.column)
            select = select.where(
                condition_sql(condition, column, exp.column(identifier(column.name), aliases[name]))
            )
        return str(select.sql(dialect=Sql))

    def _column(self, table: str, name: str) -> Column:
        found = self.model.table(table).column(name)
        if found is None:  # pragma: no cover - parse_question checked it
            raise MetricError(
                "metric_not_found", f"There is no metric or column called {name}.", name=name
            )
        return found

    # ── what is asked, and in which order ──────────────────────────────

    def _outputs(self) -> list[Output]:
        """The answer's columns. Two of one name get their table in front."""
        wanted = [
            (
                f"{g.column}_{g.grain}" if g.grain else g.column,
                Output("", "group", f"{g.table}.{g.column}", g.grain),
                g.table,
            )
            for g in self.question.group_by
        ] + [(m.name, Output("", "metric", m.reference), m.table or "") for m in self.metrics]
        counts: dict[str, int] = {}
        for name, _, _ in wanted:
            counts[name.lower()] = counts.get(name.lower(), 0) + 1
        taken: set[str] = set()
        out: list[Output] = []
        for wish, output, table in wanted:
            base = f"{table}_{wish}" if counts[wish.lower()] > 1 and table else wish
            name, number = base, 2
            while name.lower() in taken:
                name, number = f"{base}_{number}", number + 1
            taken.add(name.lower())
            out.append(Output(name, output.kind, output.of, output.grain))
        return out

    def _query(self, outputs: list[Output]) -> dict[str, Any]:
        """The question in Ossie's JSON (Wide Table Query, §3.7)."""
        groups = self.question.group_by
        dimensions = [
            {
                "field": f"{self._inside(g.table)}."
                + (self._grain_name(g) if g.grain else self._inside(g.table, g.column)),
                "alias": _quoted(output.name),
            }
            for g, output in zip(groups, outputs, strict=False)
        ]
        metrics = [
            {
                "metric": (f"{self._inside(m.table)}." if m.table else "")
                + self._inside(m.table or "", m.name, "metric"),
                "alias": _quoted(output.name),
            }
            for m, output in zip(self.metrics, outputs[len(groups) :], strict=True)
        ]
        query: dict[str, Any] = {"metrics": metrics}
        if dimensions:
            query["dimensions"] = dimensions
        return query

    def _ordered(self, sql: str, outputs: list[Output]) -> str:
        """Order and limit around the answer. Without an order asked for, the
        groups come in their own order, so the same question looks the same."""
        orders: list[exp.Expr] = []
        for order in self.question.order_by:
            position = self._position(order.name, outputs)
            orders.append(_by_position(position, order.descending))
        if not orders:
            orders = [_by_position(i + 1, False) for i in range(len(self.question.group_by))]
        if not orders and self.question.limit is None:
            return sql
        inner = sqlglot.parse_one(sql, read=Sql)
        select = exp.select("*").from_(exp.Subquery(this=inner, alias=exp.to_identifier("answer")))
        if orders:
            select = select.order_by(*orders)
        if self.question.limit is not None:
            select = select.limit(self.question.limit)
        return str(select.sql(dialect=Sql, pretty=True))

    @staticmethod
    def _position(name: str, outputs: list[Output]) -> int:
        lowered = name.lower()
        for index, output in enumerate(outputs):
            if lowered in (output.name.lower(), output.of.lower()):
                return index + 1
        raise not_understood(f"The answer has no column {name} to order by.")

    # ── what the reader has to know ────────────────────────────────────

    def _notes(self) -> list[dict[str, Any]]:
        notes: list[dict[str, Any]] = []
        filtered = [name for name in self.tables if self.access[name].row_filtered]
        if filtered:
            homes = {home.name for home in self.homes}
            notes.append(
                {
                    "code": "row_filtered",
                    "tables": filtered,
                    # Only a linked table is filtered: its missing rows end up
                    # in the group "no value" (02 §3).
                    "linkedOnly": not any(name in homes for name in filtered),
                }
            )
        hashed = [
            f"{g.table}.{g.column}"
            for g in self.question.group_by
            if self.access[g.table].of_column(g.column) == "hash"
        ]
        if hashed:
            notes.append({"code": "hashed_groups", "columns": hashed})
        return notes


def _by_position(position: int, descending: bool) -> exp.Expr:
    ordered = exp.Ordered(this=exp.Literal.number(position), desc=descending, nulls_first=False)
    ordered.meta["nulls"] = "LAST"
    return ordered


def _port(table: Table) -> exp.Table:
    source, schema, name = (exp.to_identifier(part, quoted=True) for part in table.sql_name)
    return exp.Table(this=name, db=schema, catalog=source)


def _name(name: str) -> str:
    return str(identifier(name).sql(dialect=Sql))


def _quoted(name: str) -> str:
    return '"' + name.replace('"', '""') + '"'
