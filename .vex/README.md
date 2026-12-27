# Vulnerability Exploitability eXchange (OpenVEX)

`.vex/openvex.json` records reviewed vulnerability triage decisions for Classifyre's
container images and published SPDX SBOMs in the [OpenVEX v0.2.0](https://openvex.dev/)
format.

## How it is used

- **CI (`build-image.yml`), pre-release (`release.yml`), and nightly (`image-scan.yml`)**
  all pass `trivy-config: trivy.yaml`, which loads `.vex/openvex.json`.
- **GitHub Releases (`sign.yml`)** attach `.vex/openvex.json` as
  `classifyre-<version>.openvex.json` alongside the SPDX SBOMs so downstream
  scanners (Trivy, Grype, etc.) can evaluate our triage statements automatically.

## When to add a statement

Only add a `not_affected` statement when:
1. A fixable CVE cannot be upgraded immediately (or a transitive dependency is
   not reachable in our runtime), **and**
2. You have verified the vulnerable code path is not present or not executable.

Always fix the dependency first whenever a patched version exists. When adding a
statement, bump `version`, update `timestamp`, and include a clear
`impact_statement` plus a standard OpenVEX `justification`
(`component_not_present`, `vulnerable_code_not_present`,
`vulnerable_code_not_in_execute_path`, `vulnerable_code_cannot_be_controlled_by_adversary`,
or `inline_mitigations_already_exist`).

A `fixed` statement is for a package we fixed ourselves, where scanners keep
reporting the CVE because the distribution lists no fixed version. Avoid it:
Artifact Hub does not read OpenVEX and shows the finding all the same, so rather
take the package from a distribution that has the fix. The statement must name
the exact package version that has the fix: one without a version would also hide
the vulnerable package. When that version changes, the nightly scan reports the
CVE again. Check that the new version has the fix, then update the statement.

### Example statement

```json
{
  "vulnerability": { "name": "CVE-2026-XXXXX" },
  "products": [
    { "@id": "pkg:oci/classifyre/api" }
  ],
  "subcomponents": [
    { "@id": "pkg:npm/example@1.2.3" }
  ],
  "status": "not_affected",
  "justification": "vulnerable_code_not_in_execute_path",
  "impact_statement": "Classifyre only imports sub-module X; vulnerable function Y is never loaded or called."
}
```
