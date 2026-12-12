# Security Policy

## Supported Versions

Security fixes are released for the latest minor version of Classifyre. If you are running an older release, please upgrade to the current version before reporting an issue or confirm whether the behaviour still reproduces on the latest release.

| Version | Supported |
| ------- | --------- |
| Latest minor release (`v0.10.x`) | Yes |
| Older releases | No |

## Reporting a Vulnerability

**Please do not report security vulnerabilities through public GitHub issues, pull requests, or discussions.**

Instead, [report it privately on GitHub](https://github.com/classifyre/classifyre/security/advisories/new), or email **`contact@classifyre.com`** with **`Security`** in the subject line. Include:

- A clear description of the vulnerability and the affected component (web app, API, SQL gateway, MCP server, scan/query worker, Docker image, or Helm chart).
- The Classifyre version (or commit hash) and deployment setup (Docker, Kubernetes, OpenShift).
- Steps to reproduce or a minimal proof of concept, plus your assessment of impact.

### What to Expect

- **Acknowledgment:** We aim to acknowledge receipt within **2 business days**.
- **Triage & updates:** We will confirm reproducibility, assess severity, and keep you updated as a fix is prepared.
- **Coordinated disclosure:** Please allow us reasonable time to develop, verify, and publish a patch before publicly disclosing details. Once a fix is released, we will publish release notes describing the impact and remediation (and credit reporters if they wish).

## Deployment Model & Certifications

- **Self-hosted open source:** Classifyre is 100% Apache-2.0 open-source software that runs on your own infrastructure (Docker, Kubernetes, or OpenShift). There is **no multi-tenant Classifyre SaaS**.
- **Certifications:** Classifyre does **not** currently hold SOC 2 or ISO 27001 certification.
- **Security overview:** For a plain-language summary of what Classifyre stores on your infrastructure, how access control, masking, offboarding, and SQL read logging work, and what Classifyre does not do, see [classifyre.com/security](https://www.classifyre.com/security/).
