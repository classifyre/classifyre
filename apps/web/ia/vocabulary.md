# Vocabulary

One word per thing, in the interface, the documentation and error messages. Code may keep its own names: `inquiry` is a watch, `runner` a scan, `severity` a priority. Texts live in `i18n/<language>.json`.

This page decides the English word and what it means. The word in every other language is in [packages/i18n/glossary.json](../../../packages/i18n/glossary.json), together with words never to use; the German column below repeats it. The app, the messages of the API, the website and its posts all use the same words.

`agreed`: use it. `proposed`: in use today beside other words; the choice waits for a person ([gaps.md](gaps.md)). Until then follow the screen you are on, and add no third word.

| English                               | German                                | Means                                                                 | Not                                                       | State          |
| ------------------------------------- | ------------------------------------- | --------------------------------------------------------------------- | --------------------------------------------------------- | -------------- |
| Workspace                             | Arbeitsbereich                        | the walls around sources, findings and incidents                       | namespace, space                                          | agreed         |
| Tenant                                | Mandant                               | the organisation that owns workspaces                                 | organisation, account                                     | agreed         |
| Source                                | Quelle                                | a connected system                                                    | connector, data source                                    | agreed         |
| Scan                                  | Scan                                  | one pass over a source                                                | run, runner                                               | agreed         |
| Run                                   | Lauf                                  | one execution of a workflow, test or training                         | job, execution                                            | agreed         |
| Keep files in                         | Dateien aufbewahren in                | the S3 source and bucket for uploads                                  | object storage, storage backend                           | agreed         |
| Keep results in                       | Ergebnisse aufbewahren in             | the source and its bucket, database or catalog for a workflow's tables | output location, destination, sink                        | agreed         |
| Spark engine                          | Spark-Engine                          | a source that only computes, chosen under "Runs on"                   | Spark source, cluster, compute                            | agreed         |
| Asset                                 | Asset                                 | a table, file or page in a source                                     | object, item, document; the list is not "Discover Assets" | agreed         |
| Finding                               | Befund                                | something a detector found                                            | match, hit, result                                        | agreed         |
| Priority                              | Priorität                             | how much a finding or incident matters                                | severity, risk                                            | agreed         |
| Detector                              | Detektor                              | a rule or model that reports findings                                 | classifier, rule                                          | agreed         |
| Custom detector                       | Custom-Detektor                       | a detector somebody made here                                         | eigener Detektor                                          | proposed, IA-9 |
| Data Product                          | Datenprodukt                          | tables made ready for others                                          | dataset, shared dataset                                   | agreed, IA-9   |
| Output port                           | Output-Port                           | one table a Data Product offers                                       | output, endpoint                                          | agreed         |
| Metric                                | Kennzahl                              | one number with one agreed calculation                                | measure, KPI, indicator, Metrik                           | proposed       |
| Calculation                           | Berechnung                            | how a metric is made from columns                                     | expression, definition                                    | proposed       |
| Group by                              | Gruppieren nach                       | split a number by a column                                            | dimension, breakdown, slice                               | proposed       |
| Key                                   | Schlüssel                             | the columns that identify one row                                     | primary key, identifier                                   | proposed       |
| Link                                  | Verknüpfung                           | how one table leads to another                                        | relationship, join, relation                              | proposed       |
| Business object                       | Geschäftsobjekt                       | a kind of thing with properties, such as Customer                     | entity (one real thing), entity type, class               | proposed       |
| Value type                            | Wertetyp                              | what a property holds, such as Customer number                        | data type, domain                                         | proposed       |
| Property                              | Eigenschaft                           | what is known about a business object                                 | attribute, field                                          | proposed       |
| Holds                                 | Enthält                               | which business object the rows of a table are                         | mapping                                                   | proposed       |
| Model (map view)                      | Modell                                | the view of the map that draws business objects and their properties  | ontology, schema, diagram                                 | proposed       |
| Workflow                              | Workflow                              | code that builds tables                                               | pipeline, job                                             | agreed         |
| Live query / Workflow / Built elsewhere | Live-Abfrage / Workflow / Anderswo gebaut | the ways a Data Product is built                                      | Live SQL, in Classifyre, elsewhere, external                        | agreed         |
| Incident                              | Vorfall                               | something is wrong with the data: what it affects, evidence, resolution | case, investigation, issue, alert                         | agreed         |
| Affected                              | Betroffen                             | the sources, workflows and Data Products of an incident               | impacted, linked, related                                 | agreed         |
| Resolved / Resolution                 | Gelöst / Lösung                       | an incident that is over, and how it was solved                       | closed, conclusion                                        | agreed         |
| Recovered                             | Wieder in Ordnung                     | what was wrong with an affected object is over                        | healed, fixed, resolved                                   | agreed         |
| Watch                                 | Beobachtung                           | a saved question that keeps matching                                  | inquiry, query, Überwachung                               | agreed         |
| Lead                                  | Hinweis                               | something an incident suggests looking at                               | suggestion                                                | agreed         |
| Evidence                              | Beweismittel                          | what supports or weakens a hypothesis                                 | proof, Belege                                             | agreed, IA-9   |
| Term                                  | Begriff                               | a word with an agreed meaning                                         | tag, label                                                | agreed         |
| Tag                                   | Tag                                   | planned: a fact about an asset, column, Data Product or link          | label, attribute, property                                | proposed       |
| Choice                                | Auswahlwert                           | planned: one of the values a tag allows                               | option, enum, allowed value                               | proposed       |
| Keywords                              | Stichwörter                           | planned: free words on a Data Product, for search; today "Tags"       | tags                                                      | proposed       |
| Concept / Entity                      | Konzept / Entität                     | the two kinds of term: an idea, or one real thing                     | –                                                         | agreed         |
| Certified                             | Zertifiziert                          | an asset whose governance is complete                                 | active, approved                                          | proposed, IA-8 |
| Automated agent                       | Automatisierter Agent                 | an AI worker that reacts to events                                    | autopilot, harness, bot                                   | proposed, IA-7 |
| Agent                                 | Agent                                 | the AI tool a person already uses, connected with their own MCP token | assistant, bot                                            | proposed, IA-7 |
| Version                               | Version                               | one saved state of a workflow, that can be put back                   | revision, commit, history                                 | agreed         |
| Follow / Mute                         | Folgen / Stumm                        | be told about a record, or not                                        | subscribe, watch                                          | agreed         |
| Needs you                             | Wartet auf Sie                        | a notification that asks its reader to do something                   | action required, pending                                  | agreed         |
| AI chat                               | KI-Chat                               | the assistant beside a page                                           | assistant, copilot                                        | proposed, IA-7 |

`lib/vocabulary.spec.ts` fails when a label brings back a word that was replaced. When you rename something: add the old English word to `replaced` in `glossary.json` (checked in the app, the API, the website and the posts), change its term there in all languages, and add rules that only fit the app to the spec.

## A changed or new text

It is not finished until every language has it: `bun run i18n sync`, then follow [packages/i18n/README.md](../../../packages/i18n/README.md). The commit hook and CI fail otherwise.

## How to write a label

- **Sentence case:** "Last scan", not "Last Scan". Product objects keep their capitals: Data Product.
- **New** on the button and title that open a form. **Create** on the button that finishes it. **Add** puts something that exists into something else: "Add to incident".
- **Delete** destroys the thing. **Remove** takes it out of a list and leaves it alone. **Purge** empties a source or queue and always says of what.
- **Activity** is who did what. **Timeline** is an incident's events in time.
- **Updated** for the last change by a person, **Last scan** for the last look at the source.
- Menus and tabs are nouns, buttons are verbs.
- No "Successfully", no "Please", no exclamation marks. An error says what happened and what to do.
