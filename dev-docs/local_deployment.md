# Local CI/CD Guide

## Overview

Everything is in `.github/workflows`. Three of them do the work:

| Workflow | Runs | What it does |
| --- | --- | --- |
| `ci.yml` | every push | lint, types, tests, the images for both CPU types, the smoke test on the all-in-one image, OpenShift and the VPS, and on `develop` the upgrade from the last releases |
| `release.yml` | by hand, on `develop` | needs a green CI on that very commit and no critical vulnerability with a fix; publishes images, chart and PyPI packages, signs them, updates the showcase and starts the next version |
| `image-scan.yml` | every night | known vulnerabilities in the images of `develop` and of the latest release; keeps one issue about them |

The others:

| Workflow | Runs | What it does |
| --- | --- | --- |
| `codeql.yml` | `develop`, pull requests, weekly | security mistakes in our own code |
| `dependency-review.yml` | pull requests | stops new dependencies with critical advisories |
| `changelog.yml` | pull requests | asks for a release note, or the `skip-changelog` label |
| `architecture.yml` | every push | is `docs/architecture` valid, does it match the code |
| `js-deps.yml`, `python-deps.yml`, `chart-deps.yml` | Mondays | pull requests for what Dependabot does not reach: indirect JS packages, the CLI's `uv.lock`, the charts of `helm/otel-receiver` |
| `dependabot-codegen.yml` | Dependabot's branches | adds the regenerated files and starts CI on them |
| `major-versions.yml` | monthly | an issue about new majors that need a migration |
| `dockerhub-cleanup.yml` | every night | removes branch tags, never a release |
| `preview-cleanup.yml` | every hour | removes previews from the VPS whose time is up |
| `artifacthub.yml` | when its file changes | the chart's owner data on Artifact Hub |

`build-image.yml`, `sign.yml` and `openshift.yml` are called by the ones above,
as `preview.yml` and `deploy-showcase.yml` are, which can also be started by
hand. A called workflow's runs show under its caller, so its own page on GitHub
stays empty.

Rules CI checks (`actionlint`, `zizmor`): every action is pinned to a commit,
which Dependabot moves; a workflow's token can only read unless a job says why
it needs more. Branches with dependency updates (`dependabot/*`, `deps/*`) build
the images but do not push them, and get no secrets.

The images go to Docker Hub (`classifyre/web`, `api`, `cli`, `postgres`,
`postgres-upgrade`, `all-in-one`) with a tag made from the branch name:
`feat/my-feature` becomes `feat-my-feature`.

---

## Prerequisites

```bash
brew install act          # local GitHub Actions runner
gh auth login             # authenticate with GitHub
# Docker Desktop must be running
```

You also need a **classic GitHub PAT** with `write:packages` scope to push to GHCR. The token is
stored in `.secrets` at the repo root (gitignored). Source it before running any script:

```bash
source .secrets   # exports GHCR_PAT (and GITHUB_TOKEN)
```

If you ever need to rotate or create a new token, go to
<https://github.com/settings/tokens/new>, select **classic**, tick `write:packages`, then update
the `GHCR_PAT` line in `.secrets`.

> The `gh auth login` OAuth token (`gho_*`) typically lacks `write:packages` and cannot push
> Docker images. A dedicated classic PAT is required.

---

## Run the full CI pipeline locally

```bash
# From repo root
source .secrets
./scripts/ci-local.sh
```

This runs validate + all four docker builds in a single `act` invocation.

**Useful flags** (assumes you've already run `source .secrets`):

```bash
# Only the validate job (no docker build) — fast feedback loop
./scripts/ci-local.sh -j validate

# Only docker builds (reuses artifacts cached from a previous validate run)
./scripts/ci-local.sh -j docker

# Dry run — see what would execute
./scripts/ci-local.sh --dryrun

# Verbose output
./scripts/ci-local.sh -v
```

First run will pull the `catthehacker/ubuntu:act-22.04` runner image (~1.5 GB). Subsequent runs
use the cache.

---

## How it works (architecture)

### Why the web is pre-built in validate, not in Docker

Next.js uses the SWC compiler (`@next/swc-linux-x64-gnu` / `@next/swc-linux-arm64-gnu`), which
is a native Rust binary. On Apple M-series Macs, cross-compiling a `linux/amd64` Docker image
requires QEMU x86_64 emulation. Bun (used to run `next build`) crashes under QEMU with SIGSEGV.

**Fix**: the validate job builds the web on the native arm64 runner (no QEMU), then uploads the
`.next/standalone`, `.next/static`, and `public/` directories as a `web-dist` artifact. The docker
job downloads this artifact and passes it to Docker BuildKit via `--build-context web-dist=...`.
The `web-builder` Dockerfile stage is a `busybox` image that simply COPYs from the artifact —
no bun required inside Docker.

The standalone output is arch-agnostic JavaScript (the SWC binary is only needed during the
build itself, not in the output).

### Why `cp -rL` is used when staging the web-dist artifact

Bun stores packages in `node_modules/.bun/<pkg@ver>/node_modules/<pkg>/` with a top-level symlink
at `node_modules/<pkg>`. Next.js NFT (node file tracer) copies the files from the `.bun/` target
but does **not** recreate the top-level symlink in the standalone output.

`actions/upload-artifact@v4` excludes dotfile directories (`.bun/`) by default. Without the
symlink fix, the artifact contains dangling symlinks and the web server fails at runtime with
"Cannot find module 'styled-jsx'" (and potentially others).

**Fix**: `cp -rL` (follow symlinks) is run on `standalone/` before upload. This converts
every `node_modules/<pkg>` symlink into a real directory, so `.bun/` is no longer needed at
runtime and its exclusion from the artifact is harmless.

### Artifact flow

```
validate job (arm64 native runner)
  bun run build → apps/api/dist/ + apps/web/.next/ + packages/api-client/src/generated/
  → uploads: api-build, codegen, web-dist

docker job (arm64 runner, Docker BuildKit targets linux/amd64)
  downloads: api-build → api-dist/
             codegen   → codegen/
             web-dist  → web-dist/
  docker buildx build
    --build-context api-dist=./api-dist
    --build-context codegen=./codegen
    --build-context web-dist=./web-dist
    --push ghcr.io/classifyre/unstructured/{web,api,cli}:<branch-tag>
```

### Apple M-series note

The `.actrc` intentionally does **not** set `--container-architecture linux/amd64`. That flag
forces all containers (including the validate runner) to use QEMU x86_64, which crashes bun and
uv. Instead:

- The validate job runs in a native arm64 container.
- Docker BuildKit cross-compiles to `linux/amd64` via Docker Desktop's Rosetta 2, which is much
  more stable than software QEMU for full-stack builds.

---

## Branch previews on the VPS

| Branch     | Image tag                      | Namespace            | How deployed                                                  |
| ---------- | ------------------------------ | -------------------- | ------------------------------------------------------------- |
| any branch | `:feat-my-branch`              | `preview-<branch>`   | CI installs it, runs the smoke test and removes it again      |
| `main`     | `:x.y.z` / `:latest`           | `classifyre`         | The showcase: Release workflow, or **Deploy Showcase** by hand |

Every push builds the branch's images and installs them in a namespace of the
branch's own (`.github/workflows/preview.yml`). A branch name too long for a
namespace is cut and gets a piece of its hash. Afterwards, passed, failed or
cancelled, the namespace goes with its database, its volumes and the images it
pulled. The node has room for one preview next to the showcase, so previews
take turns.

**Keep one running:** Actions → **CI** (or **Preview**, when the images are
already built) → Run workflow → pick the branch and tick the box. It stays for
24 hours, or until the next push to its branch; the run's summary says how to
open it. While it is up other branches get no preview, only a warning.

**Remove one sooner:** Actions → **Preview Cleanup**. It also runs every hour
for what is past its time, and when a branch is deleted.

The same from a laptop:

```bash
scripts/preview.sh list
ns=$(scripts/preview.sh name feat/my-branch)
IMAGE_TAG=$(scripts/preview.sh tag feat/my-branch) scripts/preview.sh claim "$ns"
scripts/preview.sh install "$ns"
scripts/preview.sh keep "$ns"          # or it is removed after 3 hours
kubectl --kubeconfig ~/.kube/config-classifyre-vps -n "$ns" port-forward "svc/$ns-web" 3100:3100
scripts/preview.sh destroy "$ns"
```

`scripts/preview.sh` refuses every namespace that is not a preview, so it cannot
touch the showcase. The workflows need the `KUBECONFIG` repository secret.

---

## Run a local release

```bash
# From repo root (run ci-local.sh first to push :main images)
source .secrets
./scripts/ci-local.sh
./scripts/release-local.sh 0.0.5
```

The release script:

1. Bumps versions in all `package.json` files, `pyproject.toml` files, and `helm/Chart.yaml`
2. Commits (`chore(release): v0.0.5`) and tags (`v0.0.5`)
3. Pushes commit + tag to `origin/main`
4. Retags `:main` images in GHCR → `:0.0.5`, `:0.5`, `:0`, `:latest`
5. Publishes `classifyre-schemas` and `classifyre-cli` to PyPI (if `PYPI_TOKEN` is set)
6. Creates a GitHub release with auto-generated notes
7. Deploys to k3s via Helm (if `KUBECONFIG` is set)

**For k3s deploy:**

```bash
export KUBECONFIG=~/.kube/config-classifyre-vps
./scripts/release-local.sh 0.0.5
```

**For PyPI publish:**

```bash
export PYPI_TOKEN=pypi-...
./scripts/release-local.sh 0.0.5
```

Both can be combined:

```bash
export KUBECONFIG=~/.kube/config-classifyre-vps
export PYPI_TOKEN=pypi-...
./scripts/release-local.sh 0.0.5
```

If `PYPI_TOKEN` is not set, the PyPI step is skipped with a warning and the rest of the release continues normally.

---

## PyPI packages

Two Python packages are published to PyPI on every release, versioned identically to the rest of the monorepo:

| PyPI package         | Source             | Install                          |
| -------------------- | ------------------ | -------------------------------- |
| `classifyre-schemas` | `packages/schemas` | `pip install classifyre-schemas` |
| `classifyre-cli`     | `apps/cli`         | `pip install classifyre-cli`     |

After installing `classifyre-cli`, users can run:

```bash
classifyre --help
```

### GitHub Actions secret

Add your PyPI API token as a repository secret so the Release workflow can publish automatically:

```bash
gh secret set PYPI_TOKEN --body "pypi-..."
```

Create a token at <https://pypi.org/manage/account/token/> with scope limited to the `classifyre-cli` and `classifyre-schemas` projects (or "Entire account" for the first upload when the projects don't exist yet).

### First-time publish

PyPI creates the project on the first upload. Before the first release, verify the package names are available:

- <https://pypi.org/project/classifyre-cli/>
- <https://pypi.org/project/classifyre-schemas/>

If either name is taken, update `name` in the respective `pyproject.toml` and adjust the `[tool.uv.sources]` key in `apps/cli/pyproject.toml` to match.
