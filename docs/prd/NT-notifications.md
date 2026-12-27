# PRD NT · Personal notifications and email

|              |                                                                                                                            |
| ------------ | -------------------------------------------------------------------------------------------------------------------------- |
| **Status**   | Built 2026-12-27                                                                                                           |
| **Replaces** | [IAM §6.4](IAM-access-management.md) (notifications go to groups), delivery part of [GOV G-5](GOV-governed-data-assets.md) |
| **Code**     | `apps/api/src/notifications/`, `apps/web/components/notifications/`, `helm/classifyre` (`email:`)                          |

## 1. Why

A notification was one shared row sent to a group, mostly about scans. Nobody could opt out or follow something, readers of a Data Product did not hear that it broke, and there was no email.

## 2. How it works

```
something happens -> NotificationsService.notify(event, subject, to[])     API or worker
  -> job "fan-out" (worker): groups -> people, + followers, - who did it,
     - muted, - switched off, - not allowed to see it
  -> one notification_states row per person -> one email job per person -> SMTP
```

- **One catalogue** (`notification-catalog.ts`): every kind has a topic, the capability needed to see it, whether it asks for something, and whether it is emailed. The events map to kinds there. A new notification is one entry, one `notify()` call, and its name in `apps/web/i18n/*.json` (`notifications.kinds`; a spec checks it).
- **The row is the outbox.** `notify()` stores who is meant (`audience`) with the notification, then queues the job. If queueing fails, the worker's sweep finds the row. `notify()` never fails the change that caused it.
- **Rights are checked when it is handed out, and again before an email is sent**, per person and object, including grants on one table or source. One rule for that, for the bell and for the preferences: `notification-access.ts`.
- **Private:** one email per person with a single `To`. The API never tells who else was told.
- **At least once:** the key (notification, person) stops duplicates, and a worker claims an email (`email_status` from `pending` to `sending`) before it sends it. One that a dead worker left `sending` is free again after ten minutes. A crash between the server's OK and our write can send one email twice.
- **Links stay in the app:** an address that is not a path of this app is dropped (`notification-links.ts`), also one an agent wrote.
- **Only the worker knows the mail server** ([ADR 0017](../adr/0017-email-goes-through-a-mail-server-of-the-customer.md)).

## 3. Rules

- **Opt-out, not opt-in.** `notification_opt_outs` holds only what somebody switched off, so a new kind starts on. `notification_follows` holds `follow` or `mute` for one Data Product, asset, source or workflow.
- **Mute** does not cover kinds that ask for a decision (`needsAction`).
- Whoever caused something is not told. Exceptions pass `tellActor`.
- A scan or workflow that keeps failing is announced once, then again when it works.
- Edits of one person to one source or workflow within 30 minutes are one notification (`coalesce_key`).
- A failing rule on a Data Product's own table is told as the product's health, not twice.
- A failed scan of a source without owner, steward or custodian goes to the owning group of the workspace, and so does the news that it works again. Unusual numbers of findings do not.
- Notifications are removed after 90 days, and what somebody follows or muted once it is deleted and nothing about it waits. Rows from before this change have no recipients and are not shown.
- **Webhooks are independent:** the domain event is recorded whether or not anybody is told.

## 4. Email

- `@nestjs/mail` over SMTP; password or none. Off without `email.enabled`.
- One template (`email/notification-email.ts`): 600 px tables, inline styles, system fonts, a text part, one button, dark styles where supported. No remote picture, no tracking; the mascot is attached inline.
- **Never in an email:** values, rows, SQL, error output. A sender whose `message` may hold such text sets `emailMessage`.
- The first name comes from the identity server. Missing or odd: "Hello,".
- Headers `Auto-Submitted`, `X-Auto-Response-Suppress`, `List-Unsubscribe` (the preferences page).
- Temporary failures are tried again with growing pauses, permanent ones recorded in `email_status` and `email_error`.

## 5. For agents

MCP group `notifications`: `list_my_notifications` and `mark_notification_read`, only for the person behind the token.

## 6. Left out

Email and following for cases (they will be reworked), OAuth to Microsoft, digests, unsubscribing without signing in, Keycloak's own emails, and translated texts: titles and messages are English, in the app as before.
