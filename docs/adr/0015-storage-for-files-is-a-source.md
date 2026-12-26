---
status: proposed
date: 2026-12-25
---

# Storage for files is a source, not a setting of the installation

## Context and Problem Statement

[ADR 0012](0012-object-storage-is-optional-and-s3-compatible.md) made object storage optional and left it to an administrator to set up one bucket in Helm. Nobody in the app sees or chooses that bucket, and teams that share an installation share it. This is built ([WF §5a and §5e](../prd/WF-workflows.md)); this record describes it as it is.

## Decision Drivers

- Whoever builds a table or uploads a file knows where it goes, and can choose
- One connection form, one test and one set of rights for S3
- No new service to run and patch

## Considered Options

- An S3 source and a bucket, chosen where something will be kept (as built)
- Leave it as it is: one bucket set up by an administrator
- Ship an S3 server with the chart
- A storage object of its own beside sources

## Decision Outcome

Proposed: **uploaded files and results of workflows are kept in a source that people choose and test.** The installation has no setting for it. Only logs of finished scans are configured where Classifyre is installed (`logStorage`, off by default). The all-in-one image can still keep both on its own disk.

What ADR 0012 says about S3 itself stays: any provider, optional, and jobs exchange large files with it through signed links for one object.

- **Who may write there:** people who manage sources, or somebody who may query the source once a manager opened it for workflows. Asked on every run that writes there, copies of reads included.
- **A source in use** cannot be deleted, and cannot be pointed at another server while something is kept in it.

An S3 server in the chart is one more stateful service. A storage object of its own needs the same connection, credentials and test a second time.

### Consequences

- Good: teams keep their files in their own buckets
- Good: encryption, test, grants and audit of sources apply unchanged
- Bad: every workspace adds its S3 source before the first upload or run on Kubernetes
- Bad: keys given for reading are now used for writing, so a manager has to allow it
- Bad: files need a backup of their own, next to PostgreSQL

### Confirmation

`storage.service.spec.ts`, `storage-access.service.spec.ts` and `storage-use.spec.ts` in `apps/api/src/storage`; the smoke test in `apps/e2e` keeps results in S3.

## More Information

- Replaces ADR 0012 once a person accepts this one. ADR 0012 then gets the status `superseded by ADR-0015`; until then it stands as it was written.
- Tables in databases are a decision of their own: [ADR 0016](0016-the-api-writes-results-into-databases-of-customers.md)
- Code: `apps/api/src/storage/`, `apps/web/components/storage/`; users of it: `apps/api/src/source-file-storage.service.ts`, `apps/api/src/workflows/workflow-result.store.ts`
