# Vocabulary

One word per thing, in the interface, the documentation and error messages. Code may keep its own names: `inquiry` is a watch, `runner` a scan, `severity` a priority. Texts live in `i18n/en.json` and `i18n/de.json`.

`agreed`: use it. `proposed`: in use today beside other words; the choice waits for a person ([gaps.md](gaps.md)). Until then follow the screen you are on, and add no third word.

| English                               | German                                | Means                                                                 | Not                                                       | State          |
| ------------------------------------- | ------------------------------------- | --------------------------------------------------------------------- | --------------------------------------------------------- | -------------- |
| Workspace                             | Arbeitsbereich                        | the walls around sources, findings and cases                          | namespace, space                                          | agreed         |
| Tenant                                | Mandant                               | the organisation that owns workspaces                                 | organisation, account                                     | agreed         |
| Source                                | Quelle                                | a connected system                                                    | connector, data source                                    | agreed         |
| Scan                                  | Scan                                  | one pass over a source                                                | run, runner                                               | agreed         |
| Run                                   | Lauf                                  | one execution of a workflow, test or training                         | job, execution                                            | agreed         |
| Keep files in                         | Dateien aufbewahren in                | the S3 source and bucket for uploads                                  | object storage, storage backend                           | agreed         |
| Keep results in                       | Ergebnisse aufbewahren in             | the source and its bucket, database or catalog for a workflow's tables | output location, destination, sink                        | agreed         |
| Spark engine                          | Spark-Engine                          | a source that only computes, chosen under "Runs on"                   | Spark source, cluster, compute                            | agreed         |
| Asset                                 | Asset                                 | a table, file or page in a source                                     | object, item, document; the list is not "Discover Assets" | agreed         |
| Finding                               | Befund                                | something a detector found                                            | match, hit, result                                        | agreed         |
| Priority                              | Priorität                             | how much a finding or case matters                                    | severity, risk                                            | agreed         |
| Detector                              | Detektor                              | a rule or model that reports findings                                 | classifier, rule                                          | agreed         |
| Custom detector                       | Custom-Detektor                       | a detector somebody made here                                         | eigener Detektor                                          | proposed, IA-9 |
| Data Product                          | Datenprodukt                          | tables made ready for others                                          | dataset, shared dataset                                   | agreed, IA-9   |
| Output port                           | Output-Port                           | one table a Data Product offers                                       | output, endpoint                                          | agreed         |
| Workflow                              | Workflow                              | code that builds tables                                               | pipeline, job                                             | agreed         |
| Live query / Workflow / Built elsewhere | Live-Abfrage / Workflow / Anderswo gebaut | the ways a Data Product is built                                      | Live SQL, in Classifyre, elsewhere, external                        | agreed         |
| Case                                  | Fall                                  | findings and evidence under investigation                             | investigation                                             | agreed         |
| Watch                                 | Beobachtung                           | a saved question that keeps matching                                  | inquiry, query, Überwachung                               | agreed         |
| Lead                                  | Hinweis                               | something a case suggests looking at                                  | suggestion                                                | agreed         |
| Evidence                              | Beweismittel                          | what supports or weakens a hypothesis                                 | proof, Belege                                             | agreed, IA-9   |
| Term                                  | Begriff                               | a word with an agreed meaning                                         | tag, label                                                | agreed         |
| Concept / Entity                      | Konzept / Entität                     | the two kinds of term: an idea, or one real thing                     | –                                                         | agreed         |
| Certified                             | Zertifiziert                          | an asset whose governance is complete                                 | active, approved                                          | proposed, IA-8 |
| Automated agent                       | Automatisierter Agent                 | an AI worker that reacts to events                                    | autopilot, harness, bot                                   | proposed, IA-7 |
| Agent                                 | Agent                                 | the AI tool a person already uses, connected with their own MCP token | assistant, bot                                            | proposed, IA-7 |
| Version                               | Version                               | one saved state of a workflow, that can be put back                   | revision, commit, history                                 | agreed         |
| Follow / Mute                         | Folgen / Stumm                        | be told about a record, or not                                        | subscribe, watch                                          | agreed         |
| Needs you                             | Wartet auf Sie                        | a notification that asks its reader to do something                   | action required, pending                                  | agreed         |
| AI chat                               | KI-Chat                               | the assistant beside a page                                           | assistant, copilot                                        | proposed, IA-7 |

`lib/vocabulary.spec.ts` fails when a label brings back a word that was replaced. Add the old word there when you rename something.

## How to write a label

- **Sentence case:** "Last scan", not "Last Scan". Product objects keep their capitals: Data Product.
- **New** on the button and title that open a form. **Create** on the button that finishes it. **Add** puts something that exists into something else: "Add to case".
- **Delete** destroys the thing. **Remove** takes it out of a list and leaves it alone. **Purge** empties a source or queue and always says of what.
- **Activity** is who did what. **Timeline** is a case's events in time.
- **Updated** for the last change by a person, **Last scan** for the last look at the source.
- Menus and tabs are nouns, buttons are verbs.
- No "Successfully", no "Please", no exclamation marks. An error says what happened and what to do.
