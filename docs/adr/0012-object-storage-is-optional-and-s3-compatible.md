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

Chosen: the S3 API, with any provider. Jobs exchange large files with the storage directly, through signed links for one object.

**Changed on 2026-12-25: storage for files is a source, not infrastructure.** Uploaded files and results of workflows are kept in an S3 source and a bucket that whoever creates the workflow or uploads the files chooses and tests. The installation has no setting for it. Only logs of finished scans are configured where Classifyre is installed (`logStorage`, off by default). Considered and dropped: one bucket set up by an administrator (nobody in the app sees or chooses it), shipping an S3 server with the chart (one more stateful service to run and patch), and a storage object of its own beside sources (the same connection, credentials and test a second time).

### Consequences

- Good: gigabyte tables move without the API
- Good: no vendor tie
- Good: one connection form, one test and one set of rights for S3
- Good: teams keep their files in their own buckets
- Bad: every workspace adds its S3 source before the first upload or run on Kubernetes
- Bad: keys given for reading are now used for writing, so a manager has to allow it
- Bad: an installation without storage lacks features, and has to say so
- Bad: files need a backup of their own, next to PostgreSQL

### Confirmation

`apps/api/src/utils/s3-presign.spec.ts`; `apps/api/src/storage/storage.service.spec.ts`, `storage-access.service.spec.ts`; the picker says why a source cannot be used.

## More Information

- Recorded afterwards, on 2026-12-24, from the code and the documents below.
- Code: `apps/api/src/storage/`, `apps/web/components/storage/`; users of it: `apps/api/src/source-file-storage.service.ts`, `apps/api/src/workflows/workflow-result.store.ts`
