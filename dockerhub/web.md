<div align="center">
<img src="https://www.classifyre.com/clasifyre_icon.png" alt="Classifyre" width="96" />

# Classifyre Web

**Frontend of Classifyre — govern sources by group, mask personal data, publish certified Data Products, and query live data in the browser.**

</div>

Classifyre is a 100% Apache-2.0 sovereign data governance platform you run yourself: one governed way into the systems you already run (databases, lakehouses, dbt/Databricks/Spark outputs, file shares, Confluence, Jira, SharePoint, S3, Git). Departments, roles and groups from your directory decide who sees which tables, rows and columns; personal data is **masked inside the query** until someone is cleared to see it; teams publish versioned, self-policing **Data Products** (Bitol ODPS v1.1 + ODCS v3.2); and people use the result in SQL, Excel, Power BI and AI agents over MCP. Every read is logged; nothing leaves your servers. This `classifyre/web` image is the Next.js UI: connect and classify sources, manage groups, grants, row filters and masks, build and certify Live SQL or externally built **Data Products** (with owner consent, blast-radius view, and ODPS/ODCS YAML export), query data, review the read log, and, when something leaks, work findings into inquiries, duplicate clusters and cases. The bundled documentation is served alongside the app.

It is one of three service images — with [`classifyre/api`](https://hub.docker.com/r/classifyre/api) (backend) and [`classifyre/cli`](https://hub.docker.com/r/classifyre/cli) (scan jobs) — composed into the [`classifyre/all-in-one`](https://hub.docker.com/r/classifyre/all-in-one) image and deployed separately by the [`classifyre/classifyre-core`](https://hub.docker.com/r/classifyre/classifyre-core) Helm chart.

You normally don't run this image by hand: use the [all-in-one image](https://hub.docker.com/r/classifyre/all-in-one) for local use or the [Helm chart](https://github.com/classifyre/classifyre/tree/develop/helm) for Kubernetes.

📚 Full documentation: **https://docs.classifyre.com**

---

## Quickstart (standalone)

The UI needs a running API:

```bash
docker run -d --name classifyre-web \
  -p 3100:3100 \
  -e NEXT_PUBLIC_API_URL="http://localhost:8000" \
  -e NEXT_PUBLIC_WS_URL="ws://localhost:8000" \
  classifyre/web:latest
```

## Configuration

| Variable | Default | Purpose |
|---|---|---|
| `PORT` | `3100` | Port the web server listens on. |
| `NEXT_PUBLIC_API_URL` | *(required standalone)* | Public URL of the API (REST). Note: `NEXT_PUBLIC_*` values are baked in at build time — use the tag built for your deployment or set the API URL before building. |
| `NEXT_PUBLIC_WS_URL` | same host as API | WebSocket URL for live scan updates. |
| `NEXT_PUBLIC_POSTHOG_PROJECT_TOKEN` / `NEXT_PUBLIC_POSTHOG_HOST` / `NEXT_PUBLIC_POSTHOG_UI_HOST` | unset | Product analytics (self-hosted PostHog). Leave unset for no tracking. |

## Tags

- `latest` tracks the newest stable release; pin a version (e.g. `classifyre/web:0.6.3`) in production. API, web and CLI tags with the same version are built from the same commit — keep them in sync.

---

*Classifyre is open source: https://github.com/classifyre/classifyre · Docs: https://docs.classifyre.com*
