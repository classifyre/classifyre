"""MongoDB collections, read live (docs/prd/QC-query-connectors.md §5.5).

``<source>.<database>.<collection>``: one row per document, the columns the
scan recorded (top-level fields; objects as JSON text, lists of scalars as
lists). Only ``find`` is ever sent, with the fields the query reads and the
conditions MongoDB can apply; it may return more than they select, never
less, and every row is filtered again here.

Where MongoDB compares differently from SQL (:func:`mongodb_filter`):

* **By type.** ``{a: "5"}`` does not match the number 5, which reads as the
  text ``5`` in a text column. A condition on text therefore also lets through
  every value that is not text (``$type``), which an index answers too; all
  but lists, which it holds item by item: those only where the text of one,
  ``["a"]``, can meet the condition.
* **ObjectId and UUID** read as text; ``_id = '66f…'`` is sent as both, so
  the index on ``_id`` is used.
* **Dates** hold milliseconds: a bound with more is widened, an equality with
  more is not sent.
* **Whole numbers above 2^53** in a DOUBLE column are compared exactly by
  MongoDB and rounded by SQL: not sent.
* **Collations** can ignore case: text is compared byte by byte, as in SQL.

A field name with a ``.`` or a leading ``$`` means a path or an operator to
MongoDB: such a field is never named, the document is read whole instead.

The client, its login and TLS are the scan's own
(:class:`~src.sources.mongodb.source.MongoDBSource`).
"""

from __future__ import annotations

import datetime as dt
import logging
import re
import time
import uuid
from collections.abc import Iterator
from itertools import islice
from typing import Any

from ...utils.bson_values import bson_document
from ...utils.document_columns import DECIMAL
from ..predicate import Predicate
from .arrow import ArrowConnector, ConnectorError, ScanRequest
from .base import SourceContext, TableLocation, endpoint_label

logger = logging.getLogger(__name__)

#: Documents per batch asked of the server.
PAGE_SIZE = 1000
#: A longer ``IN`` list is filtered here instead.
MAX_IN_VALUES = 5000
_OPERATORS = {"=": "$eq", "!=": "$ne", "<": "$lt", "<=": "$lte", ">": "$gt", ">=": "$gte"}
_OBJECT_ID = re.compile(r"[0-9a-f]{24}\Z")
#: BSON types that read as text in a text column without being text. ObjectId
#: and binary are apart: they are most ``_id`` s, so ObjectIds and UUIDs are
#: compared as themselves when they can be.
_NOT_TEXT = (
    "number bool date timestamp object regex javascript javascriptWithScope dbPointer minKey maxKey"
).split()
_UUID = re.compile(r"[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}\Z")
_EXACT_IN_DOUBLE = 2**53
#: Server errors with something to say; any other gives only its number.
_MEANING = {
    8000: "refused the source's user name or password",  # Atlas
    13: "does not let the source's login read this collection",
    18: "refused the source's user name or password",
}
_TIMED_OUT = {50, 262}
#: What a server says to a condition or collation it does not have, a view to one
#: that is not its own, and compatible services to either. After any other error
#: the same read without a condition would fail too, or hide what is wrong.
_NOT_SUPPORTED = {2, 9, 72, 115, 166, 167, 168, 303, 40415}
#: How long to tell a server that a cursor is no longer needed.
_CLOSE_SECONDS = 2.0


class MongoDBConnector(ArrowConnector):
    product = "MongoDB"

    def __init__(self, source: SourceContext) -> None:
        super().__init__(source)
        self._client: Any = None

    def label(self) -> str | None:
        required = self.source.section("required")
        if required.get("cluster_host"):
            # The scan's reading of it: people paste URLs with their login.
            return f"mongodb+srv://{self.source.instance()._atlas_cluster_host()}/"
        return endpoint_label(self.source, "mongodb")

    def schema(self, location: TableLocation) -> Any:
        import pyarrow as pa

        schema = super().schema(location)
        for index, (name, kind) in enumerate(location.columns):
            exact = pa.decimal128(38, 10)
            if kind in (DECIMAL, f"{DECIMAL}[]"):
                read = exact if kind == DECIMAL else pa.list_(exact)
                schema = schema.set(index, pa.field(name, read))
        return schema

    def scan(self, location: TableLocation, request: ScanRequest) -> Iterator[Any]:
        database, name = self.require(location, "schema", "table")
        kinds = dict(location.columns)
        projection = _projection(request.columns)
        where, sent = mongodb_filter(request.predicates, kinds)
        while True:
            started = False
            try:
                for page in self._pages(database, name, where, projection, request):
                    if not started:
                        started = True
                        request.sent(sent)
                    yield page
                return
            except _FilterRefusedError as refused:
                if started or not where:
                    raise self._error(refused.cause, request) from None
                # A view with a collation of its own, or a compatible service
                # without collations: read it all and filter here.
                where, sent = {}, []

    def _pages(
        self,
        database: str,
        name: str,
        where: dict[str, Any],
        projection: dict[str, int] | None,
        request: ScanRequest,
    ) -> Iterator[list[dict[str, Any]]]:
        import pymongo
        from pymongo.errors import OperationFailure, PyMongoError

        self._connect(request)
        cursor: Any = None
        try:
            while True:
                try:
                    # Each batch gets what is left of the query's time.
                    with pymongo.timeout(request.timeout(3600)):
                        if cursor is None:
                            options = {"collation": {"locale": "simple"}} if where else {}
                            cursor = self._client[database][name].find(
                                where, projection, batch_size=PAGE_SIZE, **options
                            )
                        page = [bson_document(d) for d in islice(cursor, PAGE_SIZE)]
                except OperationFailure as exc:
                    if where and exc.code in _NOT_SUPPORTED:
                        raise _FilterRefusedError(exc) from None
                    raise self._error(exc, request) from None
                except PyMongoError as exc:
                    raise self._error(exc, request) from None
                request.stats.requests += 1
                if page:
                    yield page
                if len(page) < PAGE_SIZE:
                    return
        finally:
            if cursor is not None:
                try:
                    with pymongo.timeout(_CLOSE_SECONDS):
                        cursor.close()
                except PyMongoError:
                    # The server drops it by itself after ten minutes.
                    logger.debug("a cursor could not be closed", exc_info=True)

    def _connect(self, request: ScanRequest) -> None:
        """Find a server and sign in, on part of the query's time: the driver
        keeps trying to the very end, and an unreachable server would then
        read as a slow query."""
        import pymongo
        from pymongo.errors import PyMongoError

        if self._client is not None:
            return
        from ...sources.mongodb.source import MongoDBSettingsError

        source = self.source.instance()
        configured = int(source._connection_options().connect_timeout_ms or 30_000) / 1000
        try:
            client = source._client()
        except MongoDBSettingsError as exc:
            raise ConnectorError(str(exc)) from None
        try:
            with pymongo.timeout(min(configured, request.timeout(3600) / 2)):
                client.admin.command("ping")
        except PyMongoError as exc:
            if "certificate" in str(exc).lower():
                raise ConnectorError(
                    f"{self.where()} was not trusted, or did not trust this source: check the "
                    "CA certificate and the client certificate stored on it."
                ) from None
            if getattr(exc, "timeout", False):
                raise ConnectorError(f"{self.where()} is unreachable.") from None
            raise self._error(exc, request) from None
        request.stats.requests += 1
        self._client = client

    def _error(self, exc: Any, request: ScanRequest) -> ConnectorError:
        """Never the driver's text: it repeats the login, hosts and values."""
        code = getattr(exc, "code", None)
        if getattr(exc, "timeout", False) or code in _TIMED_OUT:
            # The query's time is up, or a shorter timeout of the source's own.
            over = request.deadline - time.monotonic() < 1
            return ConnectorError(
                f"{self.where()} did not answer in time.",
                "timeout" if over else "source_unavailable",
            )
        if code is not None:
            meaning = _MEANING.get(code, "refused the query")
            return ConnectorError(f"{self.where()} {meaning} (code {code}).")
        if type(exc).__name__ in ("AutoReconnect", "NetworkTimeout", "ServerSelectionTimeoutError"):
            return ConnectorError(f"{self.where()} is unreachable.")
        return ConnectorError(f"{self.where()} could not be read ({type(exc).__name__}).")

    def close(self) -> None:
        super().close()
        if self._client is not None:
            self._client = None
            self.source.instance().cleanup()


class _FilterRefusedError(Exception):
    def __init__(self, cause: Any) -> None:
        super().__init__()
        self.cause = cause


def _plain(name: str) -> bool:
    return bool(name) and "." not in name and not name.startswith("$") and "\0" not in name


def _projection(columns: tuple[str, ...] | None) -> dict[str, int] | None:
    """The fields to send; None for whole documents."""
    if not columns or not all(_plain(name) for name in columns):
        return None
    fields = dict.fromkeys(columns, 1)
    return fields if "_id" in fields else {**fields, "_id": 0}


def mongodb_filter(
    predicates: tuple[Predicate, ...], kinds: dict[str, str]
) -> tuple[dict[str, Any], list[Predicate]]:
    """A ``find`` filter that keeps at least every row the predicates keep,
    and the predicates in it. Values are always operands (``{$eq: value}``),
    so none can be read as an operator."""
    parts: list[dict[str, Any]] = []
    sent: list[Predicate] = []
    for predicate in predicates:
        name = predicate.column
        if not _plain(name):
            continue
        part = _condition(name, predicate, kinds.get(name, "").upper())
        if part is not None:
            parts.append(part)
            sent.append(predicate)
    if not parts:
        return {}, []
    return (parts[0] if len(parts) == 1 else {"$and": parts}), sent


def _condition(name: str, predicate: Predicate, kind: str) -> dict[str, Any] | None:
    values = list(predicate.value) if predicate.op == "in" else [predicate.value]
    if not values or len(values) > MAX_IN_VALUES:
        return None
    if kind == "VARCHAR":
        return _text_condition(name, predicate.op, values)
    if kind == "TIMESTAMP WITH TIME ZONE":
        return _time_condition(name, predicate.op, values)
    if kind not in ("BIGINT", "DOUBLE", "BOOLEAN", DECIMAL):
        return None
    operands = [_number(value, kind) for value in values]
    if any(value is None for value in operands):
        return None
    if predicate.op == "in":
        return {name: {"$in": operands}}
    return {name: {_OPERATORS[predicate.op]: operands[0]}}


def _lists(op: str, values: list[str]) -> list[str]:
    """``["array"]`` when the text of a list, which starts with ``[``, can meet
    the condition: asking for lists makes MongoDB read the whole collection."""
    first = values[0][:1]
    if op in ("=", "in"):
        possible = any(value.startswith("[") for value in values)
    elif op in (">", ">="):
        possible = first <= "["
    elif op in ("<", "<="):
        possible = first >= "["
    else:
        possible = True
    return ["array"] if possible else []


def _text_condition(name: str, op: str, values: list[Any]) -> dict[str, Any] | None:
    from bson import Binary, ObjectId

    if not all(isinstance(value, str) for value in values):
        return None
    if op in ("=", "in"):
        operands: list[Any] = list(values)
        for value in values:
            if _OBJECT_ID.match(value):
                operands.append(ObjectId(value))
            elif _UUID.match(value):
                operands.append(Binary(uuid.UUID(value).bytes, 4))
        return {
            "$or": [
                {name: {"$in": operands}},
                {name: {"$type": [*_NOT_TEXT, *_lists(op, values)]}},
                # Binary that is no UUID reads as its text. MongoDB orders
                # binary by length, subtype, then bytes.
                {name: {"$lt": Binary(bytes(16), 4)}},
                {name: {"$gt": Binary(b"\xff" * 16, 4)}},
            ]
        }
    others = [*_NOT_TEXT, *_lists(op, values), "binData"]
    branches: list[dict[str, Any]] = [{name: {_OPERATORS[op]: values[0]}}]
    if op != "!=" and _OBJECT_ID.match(values[0]):
        # Same order as their text: 24 lower-case digits.
        branches.append({name: {_OPERATORS[op]: ObjectId(values[0])}})
    else:
        others.append("objectId")
    return {"$or": [*branches, {name: {"$type": others}}]}


def _time_condition(name: str, op: str, values: list[Any]) -> dict[str, Any] | None:
    if not all(isinstance(value, dt.datetime) for value in values):
        return None
    if op in ("=", "!=", "in"):
        if any(value.microsecond % 1000 for value in values):
            return None
        operand: dict[str, Any] = {"$in": values} if op == "in" else {_OPERATORS[op]: values[0]}
    else:
        extra = dt.timedelta(microseconds=values[0].microsecond % 1000)
        bound = values[0] - extra
        if extra and op in ("<", "<="):
            try:
                bound += dt.timedelta(milliseconds=1)
            except OverflowError:
                return None
        operand = {_OPERATORS[op]: bound}
    # BSON's internal timestamp reads as a time too, and compares apart.
    return {"$or": [{name: operand}, {name: {"$type": "timestamp"}}]}


def _number(value: Any, kind: str) -> Any:
    from decimal import Decimal

    if kind == "BOOLEAN":
        return value if isinstance(value, bool) else None
    if isinstance(value, bool):
        return None
    if kind == DECIMAL:
        if not isinstance(value, (int, Decimal)):
            return None
        from bson.decimal128 import Decimal128

        exact = Decimal(value).normalize()
        # Decimal128 holds 34 digits.
        return Decimal128(exact) if len(exact.as_tuple().digits) <= 34 else None
    if not isinstance(value, (int, float)):
        return None
    if kind == "DOUBLE" and not abs(value) < _EXACT_IN_DOUBLE:
        return None
    return value
