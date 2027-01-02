# 05 · Rules (optional)

Part of [PRD TAG](README.md). Phase 13. Everything before it works without it, and nothing of it is prepared in advance except the origin `RULE` in the table.

## What it is

"Every asset that matches this filter gets this value."

```text
 RULE · Department = Finance
 For assets where    Source is Finance   and   Schema is ledger        214 match now
 Sets                Department: Finance
 Runs                after every scan                       last: 2 Jan, 3 new
```

## Decisions

| | |
| --- | --- |
| **Where** | a section *Rules* on the tag page. No page of its own, no menu entry |
| **Condition** | the filters of the asset list, saved as they are. A rule is made from a filtered list: *Always tag these* |
| **Who wins** | person, then scan, then rule (T2). A rule never replaces anything |
| **First a preview** | how many get the value, how many have another one, twenty examples. Without it a rule cannot be switched on |
| **When it runs** | after a scan, for the assets of that scan, and once when it is switched on. In the existing job queue |
| **No longer matches** | the value of the rule goes away. Nothing else does |
| **Two rules, one tag** | the one higher in the list wins. The preview shows where they overlap |
| **Circles** | a rule may not use a tag in its condition |
| **Rights** | `detector.manage` to define it, `asset.govern` to switch it on, `data.unmask` to change a rule whose protecting tag would go away somewhere |

## Left out on purpose

- Rules for columns, such as "every column called email". Detectors with a level do this already, and they look at the content, not only at the name.
- Rules written in code. Notebooks do this.
- Rules for links and Data Products.

## Worth doing if

People of the first installations tag the same filter again and again. The activity shows this: several bulk changes with the same filter and value. If that does not happen, this phase is not built.
