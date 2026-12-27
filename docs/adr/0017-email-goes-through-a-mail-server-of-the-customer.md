---
status: proposed
date: 2026-12-27
---

# Email goes through a mail server of the customer

## Context and Problem Statement

People should hear about requests, new versions and failures without having the app open. That needs a service from outside, a credential for it, and it carries names of tables and people out of the installation. This is built ([NT](../prd/NT-notifications.md)); this record describes it as it is.

## Decision Drivers

- Nothing leaves the installation unless its operator sets it up
- Works in a closed network, with what companies already have
- The API, which answers the internet, holds as few credentials as possible
- Nobody gets an email about something they may not see

## Considered Options

- SMTP to a server the operator names, off by default (as built)
- The web interface of one or more email providers
- Leave it as it is: notifications in the app, and webhooks for everything else

## Decision Outcome

Proposed: **SMTP, optional, and only the worker sends.**

- **Off by default.** Without a mail server everything stays in the app and nothing else changes.
- **One set of settings per installation**, given by the operator (`email` in Helm, `EMAIL_*` for the all-in-one image), not by a workspace.
- **Only the worker has the server, the password and the way out.** The API is told that there is one, to say so on the preferences page. The all-in-one image is one process and has all of it.
- **Encrypted, or without a password.** `starttls` and `tls` never fall back to plain text; `none` refuses a password.
- **One person per email.** What they may see is checked when a notification is handed out, and again right before it is sent. Findings, rows, SQL and error output are never in one.

Provider interfaces would mean one integration each, and none in a closed network. Webhooks reach a channel, not the one person who has to decide.

### Consequences

- Good: any mail server or relay works, also one inside the network
- Good: the action that caused an email never waits for it or fails with it
- Bad: names of tables, Data Products and people are in mailboxes, where Classifyre cannot take them back
- Bad: SMTP does not say whether an email arrived. After a crash in the middle of sending, one can come twice
- Bad: no OAuth, so Exchange Online needs a connector or another service of Microsoft

### Confirmation

`apps/api/src/notifications/email/notification-email.spec.ts`; `scripts/helm-validate.sh` checks that only the worker gets the server; the smoke test in `apps/e2e` reads an email in a test mailbox.

## More Information

- Setup: [Set Up Email](../../apps/documentation/docs/deployment/email.mdx)
- Code: `apps/api/src/notifications`
