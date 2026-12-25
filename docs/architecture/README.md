# Architecture

How Classifyre is built, for people and AI agents who change it, plan a solution on it, or examine it. How the *interface* is organised is a separate map: [apps/web/ia](../../apps/web/ia/README.md).

| Read | When you |
| --- | --- |
| [overview.md](overview.md) | want to understand the system in ten minutes |
| [model/](model/) | need to know what exists and what depends on it: the C4 model, as text |
| [gaps.md](gaps.md) | look for known weaknesses and debt, or found one |
| [reviews/](reviews/) | want to see how a larger change was judged: options, reuse, verdict |
| [../adr](../adr/README.md) | want to know why, or are about to decide something |
| [../prd](../prd/README.md) | need the detailed design of one feature |

The other files in this folder are older reports on single subjects. They describe their date, not today.

## The model

The model is [LikeC4](https://likec4.dev), in three levels: context, containers, and high-level components. Two more views show the deployments, and four show flows.

```bash
npx likec4@1.62.0 start docs/architecture/model      # look at it, updates as you type
npx likec4@1.62.0 validate docs/architecture/model   # is it valid?
node scripts/check-architecture.mjs                  # does it match the code?
```

Agents can ask it questions, such as what depends on a container: `npx likec4@1.62.0 mcp --read-only docs/architecture/model`.

The check compares the model with the chart's workloads, the services of the all-in-one image, process roles, job modes, queues and source folders. It cannot tell whether an arrow is right. That is the job of whoever changes the code.

## For every change to the backend, CLI or deployment

1. **Place it.** Find the component it belongs to in `model/components.c4`. If it fits none, stop and say so.
2. **Read the decisions** that component links to, and its entries in `gaps.md`.
3. **Judge it** with the questions below, before writing code.
4. **Decide in writing** if it meets a case under [When to write one](../adr/README.md#when-to-write-one): a `proposed` decision first, then code.
5. **Update the model in the same change** when something is added, removed or connected differently.
6. **Report the architecture impact** at the end: what changed, which decision it follows or bends, which gaps it opens or closes, and your advice. "No architecture impact" is a fine answer.

## Is it good enterprise architecture?

Answer the ones that apply. A "no" is not forbidden, but it has to be said out loud.

1. **Isolation.** Can one tenant or workspace never see, slow down or stop another?
2. **One way to read rows.** Does every read go through the data query module, with masks, row filters and a record?
3. **Least privilege.** Does each process hold only the credentials it needs, for as long as it needs them?
4. **Several replicas.** Does it work with two API pods and a separate worker? Nothing that matters lives only in memory.
5. **Failure.** What happens when the pod dies halfway? Is it safe to run again?
6. **Both deployments.** Does it work in Kubernetes *and* in the all-in-one image?
7. **Closed networks.** Does it work without internet, or say clearly what is missing?
8. **Growth.** What happens with a thousand sources, a million assets, a hundred workspaces?
9. **Operations.** Can an operator see that it is broken, and undo the upgrade?
10. **Fewer parts.** Could something we already run do this?
11. **Boundaries.** Does it add a dependency between components that had none? Can it go through the public service of the other one?

## Security findings

This repository is public. **Do not write an unfixed weakness into these files**, a commit message or an issue. Report it as [SECURITY.md](../../SECURITY.md) says, or keep it in `private/`, which git ignores.
