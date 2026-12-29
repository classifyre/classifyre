The API now exposes a database-backed readiness check at `/health/ready`, used by both the Helm chart and the all-in-one Docker image so traffic waits until the control database is reachable.
