---
status: accepted
date: 2026-12-23
---

# Object storage is optional and S3-compatible

## Context and Problem Statement

Uploads, scan logs and workflow tables are files, some of them gigabytes. They fit neither in PostgreSQL nor on the disk of a pod that may move.

## Decision Drivers

- Large files never pass through the API's memory
- Works on premises and in any cloud
- A small installation needs no storage service

## Considered Options

- Any S3-compatible storage, optional; a local folder in the all-in-one image
- Files in PostgreSQL
- A shared volume

## Decision Outcome

Chosen: the S3 API, with any provider. Jobs exchange large files with the storage directly, through signed links for one object. Without storage in a cluster, uploads are switched off and logs of finished scans are not kept.

### Consequences

- Good: gigabyte tables move without the API
- Good: no vendor tie
- Bad: an installation without storage lacks features, and has to say so
- Bad: files need a backup of their own, next to PostgreSQL

### Confirmation

`apps/api/src/utils/s3-presign.spec.ts`; the app reports whether uploads are available and why not.

## More Information

- Recorded afterwards, on 2026-12-24, from the code and the documents below.
- Code: `apps/api/src/source-file-storage.service.ts`, `apps/api/src/workflows/workflow-result.store.ts`
