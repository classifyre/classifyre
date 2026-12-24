"""One execution of a workflow's notebook: a cell, a test run or a real run."""

from __future__ import annotations

import logging
from typing import Any

from ..notebook.contract import validate_module
from ..notebook.execute import execute_notebook
from ..notebook.protocol import (
    ExecutionError,
    ExecutionMode,
    ExecutionRequest,
    ExecutionResponse,
    ExecutionStatus,
)
from ..notebook.redact import Redactor
from ..notebook.serialize import to_module_source
from .client import WorkflowClient, WorkflowError
from .sdk import WorkflowContext, workflow_namespace
from .spark import SparkSettings, explain

logger = logging.getLogger(__name__)


def _texts(value: Any) -> dict[str, str]:
    if not isinstance(value, dict):
        return {}
    return {str(key): str(item) for key, item in value.items() if item is not None}


def _names(value: Any) -> list[str]:
    return [str(name) for name in value] if isinstance(value, list) else []


def workflow_client(workflow: dict[str, Any]) -> WorkflowClient | None:
    url, token = workflow.get("callbackUrl"), workflow.get("callbackToken")
    return WorkflowClient(str(url), str(token)) if url and token else None


def workflow_spark(workflow: dict[str, Any]) -> SparkSettings | None:
    value = workflow.get("spark")
    return SparkSettings.from_dict(value) if isinstance(value, dict) else None


def workflow_packages(workflow: dict[str, Any]) -> tuple[list[Any], str | None]:
    """What to install first: the packages it declares, and the client of the
    Spark it runs on. That one follows the source, whatever was declared."""
    declared = workflow.get("packages")
    declared = declared if isinstance(declared, list) else []
    spark = workflow_spark(workflow)
    if spark is None:
        return declared, None
    name = spark.package.partition("=")[0]
    return [p for p in declared if not str(p).lower().startswith(name)], spark.package


def workflow_problem(workflow: dict[str, Any]) -> str | None:
    """Why this run cannot start, before anything is installed for it."""
    spark = workflow_spark(workflow)
    return spark.problem if spark else None


def _table_bytes(workflow: dict[str, Any]) -> int | None:
    limits = workflow.get("limits")
    value = limits.get("max_table_bytes") if isinstance(limits, dict) else None
    return value if isinstance(value, int) and value > 0 else None


def workflow_context(workflow: dict[str, Any], client: WorkflowClient | None) -> WorkflowContext:
    return WorkflowContext(
        inputs=_names(workflow.get("inputs")),
        outputs=_names(workflow.get("outputs")),
        variables=_texts(workflow.get("variables")),
        secrets=_texts(workflow.get("secrets")),
        kind=str(workflow.get("kind") or "cell"),
        client=client,
        spark=workflow_spark(workflow),
        max_table_bytes=_table_bytes(workflow),
    )


def workflow_redactor(workflow: dict[str, Any]) -> Redactor:
    """The workflow's secrets, and the tokens its own code could print."""
    secrets = [*_texts(workflow.get("secrets")).values()]
    if workflow.get("callbackToken"):
        secrets.append(str(workflow["callbackToken"]))
    spark = workflow_spark(workflow)
    if spark and spark.token:
        secrets.append(spark.token)
    return Redactor(secrets)


def execute_workflow(
    request: ExecutionRequest,
    workflow: dict[str, Any],
    context: WorkflowContext,
    redactor: Redactor,
) -> ExecutionResponse:
    cells = workflow.get("cells")
    cells = cells if isinstance(cells, list) else []
    # Python the parser refuses fails before the first cell runs, not after
    # everything above it did its work.
    report = validate_module(to_module_source(cells), required=())
    if not report.ok:
        problem = report.violations[0]
        return ExecutionResponse.failure(
            request.mode,
            ExecutionError(
                type="SyntaxError",
                message=problem.message,
                cell_id=problem.cell_id,
                line=problem.line,
            ),
            execution_id=request.execution_id,
            failed_cell_id=problem.cell_id,
        )
    response = execute_notebook(
        cells,
        mode=request.mode,
        target_cell_id=request.target_cell_id,
        context=context,
        redactor=redactor,
        max_output_bytes=request.max_output_bytes,
        execution_id=request.execution_id,
        revision=request.revision,
        namespace_builder=workflow_namespace,
        contract_required=(),
    )
    response.result = {"outputs": context._written_outputs()}
    if response.error is not None:
        response.error.message = explain(workflow_spark(workflow), response.error.message)
    missing = context._missing_outputs()
    if response.status is ExecutionStatus.SUCCESS and request.mode is ExecutionMode.ALL and missing:
        # Publishing would otherwise drop a table people read, silently.
        response.status = ExecutionStatus.ERROR
        response.error = ExecutionError(
            type="MissingOutput",
            message=(
                f"The workflow never wrote {', '.join(missing)}. Every declared output "
                "must be written in each run."
            ),
        )
    return response


def deliver(client: WorkflowClient | None, response: ExecutionResponse) -> None:
    if client is None:
        return
    try:
        client.finish(response.to_dict())
    except WorkflowError as exc:
        logger.error("Could not deliver the run's result: %s", exc)
