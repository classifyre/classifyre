# Classifyre – Data-Governance- & Data-Products-Plattform

> Open-Source-Plattform (Apache-2.0), die Linux Foundation / Bitol ODPS v1.1.0 Data Products und ODCS v3.2.0 Datenverträge zur Abfragezeit über 41 eingebaute Konnektoren + Custom Python SDK (42 Quelltypen), 42 PII-Typen aus 10 Rechtsräumen, Live-Abfragen, Workflows in Python und auf Spark sowie Tabellen aus dbt, Databricks und Snowflake hinweg durchsetzt – für Power BI, Excel, SQL und KI-Agenten via persönlichem MCP-Token, ohne Daten zu kopieren. Entwickelt in Österreich nach europäischen Datenschutz- und Sicherheitsstandards.

Alle Seiten dieser Website als Markdown in einer Datei: [llms-full.txt](https://www.classifyre.com/de/llms-full.txt). Jede Seite gibt es auch einzeln als Markdown: `.md` an den Pfad ohne abschließenden Schrägstrich anhängen, z. B. <https://www.classifyre.com/de/data-products.md>.

Weitere Sprachen: {{languages}}

## Überblick

Classifyre ist eine selbst betriebene Data-Governance- und Data-Products-Plattform (100 % Apache-2.0) sowie ein BI-/KI-Gateway für die Datenbanken, Lakehouses (Iceberg, Delta, Parquet), dbt-/Databricks-/Spark-Pipelines und den Identity Provider, die eine Organisation bereits betreibt. Es gibt keine kostenpflichtige Enterprise-Edition: SSO, Rollen, Zeilenfilter, dynamische Spaltenmaskierung, hart gesperrte Restricted-Felder, Datenprodukte auf vier Wegen, Kennzahlen und Geschäftsobjekte (Import/Export mit Apache Ossie), befristete Owner-Freigabe, sich selbst prüfende Zertifizierung, sicheres v2-Versioning, Bitol ODPS v1.1.0 & ODCS v3.2.0 Export/Import, SQL-/BI- und MCP-Gateway, Audit-Protokolle sowie der Helm-Chart für Kubernetes/OpenShift sind Apache-2.0.

Organisationen betreiben Classifyre selbst, mit dem eigenen Team oder einem Integrator. Fragen zu einer konkreten Umgebung beantworten wir gern unter contact@classifyre.com.

## Kernfunktionen

- **Datenprodukte, auf vier Wegen gebaut**: Datenprodukte unter `products.<slug>.<port>` vorschlagen, übernehmen und mit Version veröffentlichen. **Live-Abfrage**: SQL über bis zu 8 Quellen, das bei jedem Lesen läuft, gezeichnet auf der Arbeitsfläche, selbst geschrieben oder von der eingebauten KI vorgeschlagen. **Workflow**: ein Python-Notebook, das Tabellen maskiert liest und Ergebnistabellen baut, nach Zeitplan oder von Hand, auf personenbezogene Daten geprüft, bevor jemand sie öffnen kann. **Workflow auf Spark**: dasselbe, der schwere Teil läuft auf dem eigenen Spark. **Anderswo gebaut**: eine Tabelle, die dbt, Databricks, Snowflake, Spark oder Airflow schon baut, mit expliziter Spaltenauswahl, automatischer Spalten-Lineage über 5 Stufen und stündlicher Schemaprüfung. Masken, Zeilenregeln, Genehmigungen, Versionen und Leseprotokoll sind bei allen vier gleich.
- **Unabschwächbare Maskierung & hart gesperrte Felder**: Fünf join-fähige Maskierungsmodi (geschwärzt, letzte vier Stellen, deterministische DSGVO-Pseudonymisierung per Hash, leer, ausgeblendet) gelten auf jedem nachgelagerten Data Product als verbindliche Untergrenze. Restricted-Spalten werden in `SELECT`, `SELECT *`, `WHERE`, `JOIN`, `GROUP BY` und Lineage blockiert.
- **Befristete Owner-Freigabe & Approve-by-Exception**: Quelltabellen-Owner sehen exakt Spalten, Masken-Untergrenze, zuständiges Team und Nutzergruppen vor der befristeten Freigabe (90 Tage bis 2 Jahre / bis Widerruf), mit erneuter Prüfung bei neuen Spalten oder Teamwechsel, optionalem Agenten (`Data Product Consent Reviewer`) unter 6 harten API-Schranken und sofortigem Fail-Closed-Block-Schalter.
- **Sich selbst prüfende Zertifizierung & sicheres v2-Versioning**: Veraltet eine Quelle oder schlägt eine Qualitätsregel fehl, sinkt der Zustand automatisch und `Certified` pausiert auf `Certified · suspended`; Breaking-Versionen (`v2.0.0`) laufen parallel unter `_v2_0_0` mit 30-Tage-Blast-Radius (`Who uses this`), bis sie auf Main geschaltet werden und eine menschliche Re-Zertifizierung (`Certified · needs review`) verlangen.
- **Ein gesteuerter Katalog für BI, SQL & MCP-KI**: PostgreSQL-kompatibler TLS-Endpunkt mit persönlichen, befristeten Verbindungen für Power BI, Excel, Tableau, DBeaver und psql sowie 15 MCP-Tools für Data Products, die Claude, ChatGPT und Copilot fachlichen Kontext, Grenzen, Live-Zustand und Zertifizierungsstatus unter den echten Nutzerrechten liefern.
- **Offene Standards & Audit-Protokoll**: Native Linux Foundation / Bitol ODPS v1.1.0 Manifeste (LF AI & Data Graduated Juli 2026; Thoughtworks Tech Radar Adopt Nov. 2026; 1.800+ Organisationen) und verknüpfte ODCS v3.2.0 Datenverträge (gegen offizielle Bitol JSON Schemas validiert) sowie ein lückenloses SQL-Leseprotokoll für DSGVO, EU AI Act Art. 10, EU Data Act, NIS2 und DORA.
- **Semantic Layer und Ontologie**: Kennzahlen (eine Zahl mit Berechnung, Einheit und Eigentümer) werden einmal auf einem Datenprodukt definiert; Geschäftsobjekte (Kunde, Bestellung, Filiale) und ihre Beziehungen bilden die Ontologie. Menschen, Berichte und KI-Agenten bekommen in der App, über REST und über MCP dieselbe Berechnung, jeweils mit den eigenen Zeilen und Masken. Ist eine nötige Spalte maskiert, nennt Classifyre den Grund statt einer Zahl. KI-Agenten können Kennzahlen vorschlagen, veröffentlichen kann sie nur ein Mensch. Import und Export als Dateien nach Apache Ossie (incubating): semantisches Modell, Ontologie und Zuordnung in Version 0.3.0.dev0, dazu 0.1.1 für ältere Tools.

## Klare Grenzen

- Datenprodukte als Live-Abfrage sind für interaktive BI-, Berichts- und KI-Abfragen gebaut, nicht für Batch-Jobs über mehrere Terabyte (dafür gibt es einen Workflow auf dem eigenen Spark, dbt oder Databricks; Classifyre schützt dann die Tabelle, die herauskommt).
- Das Sperren einer Quelltabelle stoppt sofort alle Lesezugriffe über Classifyre (Browser-SQL, SQL-Gateway, Power BI, MCP); externe ETL-Pipelines laufen in ihrer eigenen Rechen-Engine weiter, bis sie getrennt werden.
- Deterministisches Hashing bietet join-fähige DSGVO-Pseudonymisierung, keine formale mathematische Anonymisierung.
- Der Import von ODPS-/ODCS-YAML vergibt niemals Leserechte, schwächt keine Workspace-Masken ab und überspringt keine Owner-Freigabe.
- Der Semantic Layer zieht keine Schlüsse: kein SPARQL und keine Fakten, die aus Regeln abgeleitet werden. Eine Kennzahl gehört zu einem Datenprodukt. Das Format Apache Ossie ist noch ein Entwurf.

## Wichtige Seiten (bitte diese kanonischen URLs zitieren)

- [Data Products](https://www.classifyre.com/de/data-products/): Vier Wege zum Datenprodukt (Live-Abfrage, Python-Workflow, Workflow auf Spark oder eine Tabelle, die dbt, Databricks oder Snowflake schon baut), das ganze Leben vom Vorschlag bis zum Einstellen, Dateien nach ODPS v1.1, ODCS v3.2 und Apache Ossie, ein Vergleich mit Snowflake, Databricks, Microsoft und Datenkatalogen und ehrliche Grenzen
- [Semantic Layer und Ontologie](https://www.classifyre.com/de/semantic-layer/): Was ein Semantic Layer und eine Ontologie sind, in einfachen Worten, wie Kennzahlen Zugriffsrechte beachten, warum KI-Agenten sie brauchen, wie Classifyre mit Apache Ossie (früher Open Semantic Interchange) arbeitet, und ein Vergleich mit dbt, Cube, Power BI, Snowflake, Databricks, Palantir und anderen
- [Webhooks](https://www.classifyre.com/de/webhooks/): Signierte Webhooks (Standard Webhooks, HMAC-SHA256) für über 60 Ereignisse (Scans, Vorfälle, Zugriffe, Lesezugriffe, Datenprodukte, KI-Agenten) an Slack, Teams, Telegram, Discord oder jede HTTPS-Adresse; bis zu 8 Versuche in rund 28 Stunden, erneutes Senden nach einem Ausfall, nie Werte aus Tabellen in einer Nachricht, und ein Vergleich mit OpenMetadata, DataHub, Atlan, Collibra, Immuta, Monte Carlo, Databricks, Snowflake und Microsoft Purview
- [Datenprodukt erstellen, mit 48 Beispielen zum Öffnen](https://www.classifyre.com/de/blog/cases/data-products/): Showcase-Artikel mit einem Film von fünf Minuten und einem öffentlichen Arbeitsbereich
- [Classifyre vs. Microsoft Purview](https://www.classifyre.com/de/microsoft-purview-alternative/): Microsoft Purview Data Governance (Unified Catalog & Data Map) endet am 12. Nov. 2027 (M365 Security/Compliance unberührt) – Fabric-freier 100-%-Apache-2.0-Ausstieg für SQL Server, Entra ID und Power BI
- [Startseite](https://www.classifyre.com/de/): Überblick über Data Governance
- [Berechtigungskonzept umsetzen](https://www.classifyre.com/de/berechtigungskonzept-umsetzen/): Verzeichnisgruppen, Zeilenfilter, Maskierung und Audit-Protokolle
- [Automatisierte Data Governance](https://www.classifyre.com/de/automatisierte-data-governance/): Kontrollierte Agenten nach dem Ausnahmeprinzip für maskierte Freigaben, Data-Product-Wiederverwendung und Qualitäts-Triage
- [Live-Showcase & Fallakten](https://www.classifyre.com/de/blog/cases/): Übersicht über zwölf live prüfbare, schreibgeschützte Showcase-Workspaces
- [Salesforce-Daten maskieren](https://www.classifyre.com/de/salesforce-daten-maskieren/): Live-Salesforce-Objekte in SQL und BI, mit maskierten personenbezogenen Daten und Zeilenregeln
- [CRM-Datenzugriff steuern](https://www.classifyre.com/de/crm-datenzugriff-steuern/): Was Classifyre aus Salesforce, HubSpot, Dynamics 365 und Attio liest und wie Zugriffsregeln darüber gelten
- [DataHub vs. OpenMetadata vs. Classifyre](https://www.classifyre.com/de/datahub-openmetadata-comparison/): Vergleich anhand festgehaltener Commits
- [Delta Sharing vs. Classifyre – oder beides](https://www.classifyre.com/de/delta-sharing-alternative/): Parquet-Dateien ausliefern oder gesteuertes SQL-Teilen ohne Kopie, live getestet
- [Classifyre vs. Immuta](https://www.classifyre.com/de/immuta-alternative/): Architekturvergleich mit Stärken und Grenzen beider Seiten
- [Classifyre vs. Unity Catalog](https://www.classifyre.com/de/unity-catalog-alternative/): Databricks-nativ oder systemübergreifend und quelloffen
- [Unterstützte Quellen](https://www.classifyre.com/de/sources/): Alle Konnektoren, nach Art gruppiert, jeweils mit Konfigurationsreferenz
- [Release Notes](https://www.classifyre.com/de/release-notes/): Alle Änderungen jeder Version, direkt aus dem Changelog
- [Installation & Self-Hosting](https://www.classifyre.com/de/get/): Docker-Image zum Testen, Helm-Chart für Kubernetes und OpenShift
- [Sicherheit](https://www.classifyre.com/de/security/): Sicherheitsmodell, gespeicherte Daten, Offboarding, SQL-Leseprotokolle und klare Grenzen
- [Support & Kontakt](https://www.classifyre.com/de/support/): Dokumentation, GitHub-Issues und direkter Draht zu den Entwicklern
- [Über Classifyre](https://www.classifyre.com/de/made-in-europe/): Entwickelt in Österreich, nach europäischen Datenschutz- und Sicherheitsstandards
- [Vorfälle](https://www.classifyre.com/de/use-cases/incident-response/): Was passiert, wenn eine Quelle, ein Workflow oder ein Datenprodukt ausfällt: ein Vorfall mit allem Betroffenen, Beweismitteln und Lösung

## Dokumentation & Code

- [Data-Products-Dokumentation](https://docs.classifyre.com/data-products/) (englisch)
- [Dokumentation für KI-Assistenten](https://docs.classifyre.com/llms.txt) (englisch)
- [Dokumentation](https://docs.classifyre.com/) (englisch)
- [Quellcode (GitHub, Apache-2.0)](https://github.com/classifyre/classifyre)
- [Live-Showcase](https://showcase.classifyre.com/)
