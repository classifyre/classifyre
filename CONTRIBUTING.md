# Contributing to Classifyre

Thank you for helping. Bug reports, documentation fixes and code are all
welcome. Everything in this repository is [Apache-2.0](LICENSE), and so is what
you contribute.

- **A question or an idea:** open an [issue](https://github.com/classifyre/classifyre/issues).
- **A security problem:** do not open an issue, see [SECURITY.md](SECURITY.md).
- **A larger change:** open an issue first, so we can agree on the approach
  before you spend time on it.

## Set up

You need Node.js 24.9 or later, [bun](https://bun.sh/), Python 3.12 with
[uv](https://docs.astral.sh/uv/), and Docker. To run the whole product you also
need k3d, Skaffold and Helm.

```bash
bun install
./scripts/dev/create-cluster.sh
./scripts/dev/start.sh
./scripts/dev/web-iam.sh   # the web app, in a second terminal
```

Details: [scripts/dev/README.md](scripts/dev/README.md). The repository layout
is in the [README](README.md#repository-layout).

## Before you open a pull request

1. Branch from `develop`, and open the pull request against `develop`.
2. Add tests for what you change.
3. Run the checks for the parts you touched:

   ```bash
   bun run lint
   bun run typecheck
   cd apps/api && bun run test       # API
   cd apps/cli && uv run pytest tests/<your test>.py   # scanner
   bash scripts/helm-validate.sh     # Helm chart
   ```

4. If you change the API or a JSON schema, run `bun run codegen` and commit the
   result.
5. If a user would notice the change, add a release note in
   [`changelog.d/`](changelog.d/README.md). Otherwise ask for the
   `skip-changelog` label.

Never commit credentials or real personal data, not even in tests.

## Conduct

Everyone taking part follows our [Code of Conduct](CODE_OF_CONDUCT.md).
