# A recipient's laptop: the official Python connector, DuckDB and curl.
FROM python:3.12-slim
RUN apt-get update && apt-get install -y --no-install-recommends curl jq && rm -rf /var/lib/apt/lists/* \
 && pip install --no-cache-dir "delta-sharing==1.5.0" "duckdb==1.4.2" "pandas==3.1.2" "pyarrow==26.0.1"
WORKDIR /work
