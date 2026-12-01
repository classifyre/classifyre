# Quillmere Payroll: demo story and video

Measured on the dev stack on 30 November 2026. `battle.py` checks what the steps
below show. Never present Quillmere as a real customer.

## In one line

**One question across live Salesforce, PostgreSQL and Iceberg. Each person gets the
answer they may see, and company-specific secrets stay hidden.**

## The problem

Quillmere wants to know which renewals are at risk. Deals and support cases are in
Salesforce, product use is in PostgreSQL and invoices are in Iceberg. Today, someone
exports all three to a spreadsheet, including things few people should see:

- **Customer contacts**, also copied onto every case (`ContactEmail`, `ContactPhone`,
  `ContactMobile`).
- **Case text** with pasted Social Security numbers, bank details and, twice, an AWS
  key.
- **Bank-change codes** (`BCA-XXXX-XXXX`). Anyone who has a customer's code can ask to
  move that customer's payroll to another bank account. Built-in detectors do not know
  these codes.
- **Discount floors**: the biggest discounts sales may offer.

## Demo steps (about 6 minutes)

1. **The question (Nora).** Run the saved query *Renewals at risk*: **12 renewals worth
   659,000**, three in each region. Each closes within 90 days, use is down by more
   than 30%, an invoice is overdue and at least three cases are open. Customer QM-1001
   (Alder Point Clinics, West) appears in all three systems. Point out *Masked for you*
   and the hidden column count above the results.
2. **Same SQL, two people.** Run the query from the Salesforce page. **Nora** sees four
   regions, with hashed emails and the last four digits of each phone. **Caleb** sees
   one West customer, in clear.
3. **The company's own secret.** Open the *Bank-change code* detector as Idris. It is
   set to **Sensitive**, and the lower levels are greyed out because lowering the level
   would show masked data. To show the before and after, use the results below or a
   separate workspace. Here, the steward's *Restricted* setting hides the column
   whatever the level.
4. **Sensitivity labels.** As Nora, open the Case table's *Governance* tab. Account and
   routing numbers show *Sensitive · Last four*, and copied contact details show
   *Personal data*. Nobody's detector found the account and routing numbers reliably:
   **Lena, the steward, labelled them**, along with surnames.
5. **Stricter than masked.** The code column is *Restricted*. Caleb reads accounts in
   clear and still has no such column. Neither does Mara, the tenant admin, who sees no
   rows at all.
6. **Every tool, same rules.** The same question over Nora's SQL connection, and
   through an AI agent using her token, gives the same 12 renewals. The contact
   table's *Activity* names who read it.
7. **More context.** An augmentation notebook tags each Salesforce object with its data
   domain (TAG detector) and links Account to the PostgreSQL customer table.

## Before and after the detector level

No new scan ran between the two (5 scans before and after). Saved in
`.runs/detector-level-live.json`.

| Nora reads 60 bank-change codes | Level off | Level *Sensitive* |
| --- | --- | --- |
| Real codes shown | **60** | **0** |
| Shown as `****` | 0 | **60** (about 9 seconds later) |
| Level she sees | none | *Sensitive* |

Idris can change detectors but has no unmasked access to the whole workspace. He could
raise the level, but not lower or clear it, or delete the detector. Mara could lower it.

## The video

*What's in your support cases?* (5:11) is in
`apps/studio/videos/salesforce-support-cases/` (not committed). It opens with the 2025
theft in which attackers searched stolen Salesforce data for keys and passwords, then
shows four checks on this workspace. Its scenes, sources and wording rules are in that
folder's `scenario.md` and `research.md`. The article
`what-is-in-your-salesforce-cases` tells the same story in English and German.

**To film it again,** run `film/shots/capture.py` and `film/shots/other_tools.py`. Some
steps need care:

- `capture.py level` briefly lifts the code column's restriction and the detector's level,
  then puts both back. **Run `battle.py` afterwards.**
- `capture.py ask_dataset` and `publish_dataset` run only when you name them. They create
  Caleb's request and `shared.support.west_cases`. **A shared dataset can be retired but
  not deleted**, so run them once per workspace. `delivered` and `read_dataset` can be
  rerun.
- `capture.py activity` creates a token for Nora's agent and deletes it afterwards.

Nothing is kept if a screen shows a Salesforce credential or a value that step lists as
hidden. The film deliberately shows the codes before they are masked, and Caleb's real
contact details. Do not show the steward's clear view, `.env` or any token, and do not
claim speeds.
