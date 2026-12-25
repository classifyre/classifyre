"""A Spark server that runs the code of workflows (docs/prd/WF-workflows.md §5b).

It is a source because it is a connection with a sign-in, set up once and used
by many. It holds no assets of ours: only its connection can be tested.
"""

from __future__ import annotations

from collections.abc import AsyncGenerator
from datetime import UTC, datetime
from typing import Any

from ...models.generated_input import SparkConnectInput
from ...models.generated_single_asset_scan_results import SingleAssetScanResults
from ...notebook.packages import install
from ...workflow.client import WorkflowError
from ...workflow.spark import SparkSettings, close, connect
from ..base import BaseSource

NOTHING_TO_SCAN = "This source runs the code of workflows: there is nothing to scan."


class SparkConnectSource(BaseSource):
    source_type = "spark_connect"

    def __init__(
        self,
        recipe: dict[str, Any],
        source_id: str | None = None,
        runner_id: str | None = None,
    ) -> None:
        super().__init__(recipe, source_id, runner_id)
        # The base adds how to sample and what to keep of a scan; there is none.
        own = {key: recipe[key] for key in SparkConnectInput.model_fields if key in recipe}
        self.config = SparkConnectInput.model_validate(own)

    def _settings(self) -> SparkSettings:
        required, masked, optional = (
            self.config.required,
            self.config.masked,
            self.config.optional,
        )
        connection = optional.connection if optional else None
        return SparkSettings(
            address=required.address,
            version=required.spark_version,
            token=(masked.token if masked else None) or None,
            use_tls=connection is None or connection.use_tls is not False,
            ca_certificate=(connection.ca_certificate if connection else None) or None,
            databricks_cluster_id=(connection.databricks_cluster_id if connection else None)
            or None,
        )

    def test_connection(self) -> dict[str, Any]:
        settings = self._settings()

        def answer(status: str, message: str) -> dict[str, Any]:
            return {
                "timestamp": datetime.now(UTC).isoformat(),
                "source_type": self.recipe.get("type"),
                "status": status,
                "message": message,
            }

        def failure(message: str) -> dict[str, Any]:
            return answer("FAILURE", message)

        if settings.problem:
            return failure(settings.problem)
        report = install([], beside=settings.package)
        if report.error or report.skipped_reason:
            return failure(
                f"Could not install the client for Spark {settings.version}. Is that a "
                f"released version? {report.error or report.skipped_reason}"
            )
        try:
            session = connect(settings)
        except WorkflowError as exc:
            return failure(str(exc))
        except Exception as exc:
            return failure(f"Spark did not accept the connection: {exc}")
        try:
            session.sql("SELECT 1").collect()
            version = str(session.version)
        except Exception as exc:
            return failure(f"Spark could not run a query: {exc}")
        finally:
            close(session)
        if version.split(".")[:2] != settings.version.split(".")[:2]:
            return failure(
                f"The server runs Spark {version}, the source says {settings.version}. "
                "Correct the Spark version: workflows use the client of that version."
            )
        return answer("SUCCESS", f"Connected to Spark {version}.")

    async def extract_raw(self) -> AsyncGenerator[list[SingleAssetScanResults], None]:
        raise RuntimeError(NOTHING_TO_SCAN)
        yield []

    def generate_hash_id(self, asset_id: str) -> str:
        raise RuntimeError(NOTHING_TO_SCAN)

    def abort(self) -> None:
        """Nothing runs here that could be stopped."""
