# 02 · Notebooks and editor

Part of [PRD TAG](README.md). Phases 2 and 7. Notebooks that work today keep working without a change.

## 1. What changes for an author

```python
# Custom source, extract()
yield Asset(
    id="customers",
    name="customers",
    tags={
        "department": "finance",              # as today
        "used_in_regions": ["at", "de"],      # new: a list for several choices
        "keep_for": "P10Y",                   # new: checked as a period
        "retention_rule": {"after": "P10Y"},  # new: JSON
        "reviewed": True,                     # new: just a label
    },
    column_tags={"email": {"customer_data": True}},   # new
)

# Augmentation, augment(asset)
asset.tag("department", "finance")
asset.tag("customer_data", True, column="email")      # new: column=

# Custom source, augment_sources(ctx)
ctx.tag(other_asset, "department", "finance")
ctx.tag(other_asset, "customer_data", True, column="email")
```

| Today | New |
| --- | --- |
| Every value becomes text | Text, numbers, yes/no, lists and objects arrive as they are |
| Two values under one key are joined with ", " | Joined for free-text tags, as before. A list for *several choices*. For any other kind: a warning, and the first one counts |
| `Asset(tags="x")` raises `TypeError` | The asset is kept, its tags are skipped, with a warning |
| `ctx.tag()` with an unknown key raises and loses the whole batch | The right ones are saved, the others skipped, with one warning per reason |
| `ctx.tag()` raises if the API is away | Tried again three times, then a warning; nothing is retired |
| `Tag(value, severity=…)` sets a priority | The same. It only matters for tags that create findings |
| `ctx.query_detectors(type="TAG")` | Also returns `value` and `applies_to`, so a notebook can look up the choices |

`ctx.link()` and `ctx.means()` keep their own behaviour. Only tags become forgiving.

**Running a cell in the editor** outside a scan still says that `ctx.tag()` needs a scan. That is a mistake of the author in front of them, not a problem of a scan.

## 2. Where it changes

| File in `apps/cli/src` | Change |
| --- | --- |
| `notebook/sdk.py` | `_normalize_tags` keeps the type and never raises on a tag; `column_tags`; `ctx.tag(column=)`; `_send` collects the warnings of the answer |
| `augmentation/sdk.py`, `augmentation/session.py` | `asset.tag(key, value, column=)` |
| `sources/custom/source.py` | passes typed values on. **The checksum stays the same for plain text tags**, or every asset of every custom source would read as changed once |
| `detectors/custom/runners/_tag.py` | holds the finished JSON Schema and checks a value; creates a finding only if `report_finding` is on |
| `pipeline/detector_pipeline.py` | `_apply_asset_tags` collects problems per tag and reason, and fills `asserted_tags` |
| `augmentation/preview.py` | the same check, the same words |

New, in `packages/schemas`: optional `asserted_tags` in the scan result of an asset: `[{ key, value, column? }]`.

The check in the CLI is an early warning. The API checks again and decides ([R4](README.md#6-rules)).

## 3. Warnings

The text and grouping are in [01 §6](01-model-and-guard.md#6-the-guard). They appear in three places, always in the same words:

- **In the scan**, under its warnings. The scan ends as *warning*.
- **In the log** of the scan, for people who look there.
- **In the preview** of an augmentation, before any scan, beside the asset it is about.

One function makes the text in the CLI, one in the API. A shared list of examples keeps them equal, as for the values.

## 4. Scans that stop halfway

| The scan … | Tags |
| --- | --- |
| looked at an asset completely | what its source no longer says **about this asset** is removed, also if the scan stops later |
| completes | what its notebook no longer says about assets of other sources is removed |
| was stopped, failed, or covered only a part | what it said is saved, nothing is removed |
| could not save tags | nothing is removed |
| ran with sampling | assets that were not looked at keep their tags |

## 5. The editor

Three things, and no more. Real type checking of Python would need a language server, which `python-completions.ts` explains we do not run.

**1. Keys.** Inside `tags={"…`, `asset.tag("…`, `ctx.tag(asset, "…` and `ctx.tags(asset, {"…`:

```text
ctx.tag(asset, "
               ┌───────────────────────────────────────────────┐
               │ department        One choice · Finance, HR, … │
               │ keep_for          Period · P10Y               │
               │ customer_data     Label · masks as personal   │
               │ + New tag…                                    │
               └───────────────────────────────────────────────┘
```

Each entry shows the name, the description and an example. Tags that cannot be set here are left out: inside `column_tags` only tags for columns.

**2. Values.** After the key: the choices, `True` for a label, and an example for every other kind (`"P10Y"`).

**3. A mark under an unknown key.** Yellow, never red, only when the key is written as plain text: "No tag has the key departmnt. Did you mean department?" A key in a variable is not judged. It never blocks saving.

- The list comes from `GET /tags`, loaded with the editor and again when the window gets the focus back. A new tag appears without a reload.
- Workflow notebooks do not set tags, so nothing is offered there.
- `scripts/generate_sdk_completions.py` keeps making the part that describes the SDK. Tags are added to it at run time.
- "+ New tag…" opens the form in a new tab, so that the notebook is not lost.

The assistant that writes notebooks gets the same list in its context, with keys, kinds and choices, never with values that are in use.

## 6. Tests

- One test per row of the guard table, in `tests/test_notebook_tags.py`, which runs real notebooks. `tests/test_tag_problems.py` runs the shared sentences.
- `apps/api/test/tags-in-scans.e2e-spec.ts`: the same calls against PostgreSQL, with what a person set and removed.
- `tests/test_tag_values.py` runs the shared cases.
- A test that the checksum of an asset with plain text tags is what it was before.
- `python-completions` tests: keys, values, no offer inside other calls, the mark under an unknown key.
- Targeted runs only, with `CLASSIFYRE_CLI_AUTO_INSTALL_OPTIONAL_DEPS=0`.
