# Official schemas

The official JSON Schemas, unchanged, so exports and imports are checked
against the standard and not against our reading of it.

Bitol project (LF AI & Data), Apache-2.0:

- `odps-v1.1.0.schema.json`: Open Data Product Standard, https://github.com/bitol-io/open-data-product-standard
- `odcs-v3.2.0.schema.json`: Open Data Contract Standard, https://github.com/bitol-io/open-data-contract-standard

Apache Ossie (incubating), Apache-2.0, https://github.com/apache/ossie:

- `ossie-core-0.3.0.dev0.schema.json`, `ossie-ontology-0.3.0.dev0.schema.json`,
  `ossie-mapping-0.3.0.dev0.schema.json`: commit
  `f04ba81e3ba6ada74d7f19208af8709bedb10252`, the same one the metric compiler
  in `apps/cli/src/query/semantic/_ossie` is from. `scripts/update-ossie.sh`
  copies both, so they never differ.
- `ossie-core-0.1.1.schema.json`: tag `osi-0.1.1-rc1`, for tools that read
  nothing newer (`toOssie011()`). Delete it with that function.

Replace a file to move to a newer version; do not edit it.
