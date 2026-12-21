"""Runs dbt (dbt-core with dbt-postgres, both open source) on one of the kit's dbt
projects, against a database of the side namespace. Runs in the seed pod:

    load.py calls run() after seeding a workspace that has a dbt project;
    development/showcase/dbt.sh <dbt arguments> runs it again by hand.
"""

from __future__ import annotations

import os
import pathlib
import subprocess
import sys

DBT = "dbt-postgres==1.9.0"
HERE = pathlib.Path(__file__).resolve().parent


def run(project: str, database: str, args: list[str]) -> None:
    folder = HERE / project
    env = {**os.environ, "DBT_HOST": f"postgres.{os.environ.get('SOURCES_NAMESPACE', 'showcase-sources')}.svc",
           "DBT_PASSWORD": os.environ["postgresAdmin"], "DBT_DATABASE": database,
           "DBT_SEND_ANONYMOUS_USAGE_STATS": "false", "DBT_LOG_PATH": "/tmp/dbt-logs", "DBT_TARGET_PATH": "/tmp/dbt-target"}
    command = ["uv", "tool", "run", "-q", "--from", DBT, "dbt", *args, "--project-dir", str(folder),
               "--profiles-dir", str(folder)]
    print("dbt", " ".join(args), flush=True)
    subprocess.run(command, env=env, check=True)


if __name__ == "__main__":
    # dbt_run.py <project> <database> <dbt arguments…>
    run(sys.argv[1], sys.argv[2], sys.argv[3:])
