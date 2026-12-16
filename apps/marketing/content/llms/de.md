# Classifyre – Souveräne Data-Governance-Plattform

> Souveräne Data-Governance-Plattform, die Sie auf Ihrer eigenen Infrastruktur betreiben. Wer was sieht, wird bei jeder Abfrage durchgesetzt. Entwickelt in Österreich nach europäischen Datenschutz- und Sicherheitsstandards. Apache-2.0.

Alle Seiten dieser Website als Markdown in einer Datei: [llms-full.txt](https://www.classifyre.com/de/llms-full.txt). Jede Seite gibt es auch einzeln als Markdown: `.md` an den Pfad ohne abschließenden Schrägstrich anhängen, z. B. <https://www.classifyre.com/de/get.md>.

English: [llms.txt (EN)](https://www.classifyre.com/llms.txt)

## Überblick

Classifyre ist eine souveräne, selbst betriebene Data-Governance-Plattform (Apache-2.0) und ein BI-/KI-Gateway. Sie arbeitet mit den Datenbanken, Lakehouses (Iceberg, Delta, Parquet), ETL-Strecken und dem Identity Provider, die eine Organisation bereits betreibt. Es gibt keine kostenpflichtige Enterprise-Edition: SSO, Rollen, Zeilenfilter, dynamische Spaltenmaskierung, SQL-/BI- und MCP-Gateway, Datensatz-Anfragen, geteilte Datenprodukte, Audit-Protokolle und der Helm-Chart für Kubernetes/OpenShift sind Apache-2.0.

Organisationen betreiben Classifyre selbst, mit dem eigenen Team oder einem Integrator. Fragen zu einer konkreten Umgebung beantworten wir gern unter contact@classifyre.com.

## Kernfunktionen

- **Anbinden & erkennen**: 40+ bekannte Quellen (PostgreSQL, MySQL, Databricks, ODBC, Iceberg, Delta, Parquet, S3/Azure/GCS, Confluence, Jira) oder eigene Konnektoren direkt vor Ort anbinden. Mitgelieferte Erkennung für personenbezogene Daten und Secrets, dazu eigene fachliche Detektoren: Regex- und Python-Regeln bis zu lokalen CPU-Modellen für Zero-Shot-Klassifikation und privaten LLMs.
- **Gruppenbasierte Governance**: Synchronisiert mit Entra ID, Active Directory, Okta oder jedem OIDC-/SAML-Verzeichnis. Berechtigungen gelten für Gruppen, mit Ablaufdatum, benannten Ownern und Stewards, Zugriffsanfragen mit Freigabe durch den Owner und Zeilenfiltern je Abteilung oder Region, die im Zweifel sperren. Workspace-Admins sehen personenbezogene Werte standardmäßig nicht im Klartext.
- **Spalten- und Zeilenmaskierung**: Fünf Maskierungsarten (geschwärzt, letzte vier Zeichen, deterministische Pseudonymisierung per Hash, die Joins und Distinct Counts erhält, leer, ausgeblendet), durchgesetzt in der Abfrage-Engine, auf Quelltabellen wie auf geteilten Datensätzen.
- **Gesteuertes SQL, Power BI, Excel & ODBC**: PostgreSQL-kompatibler TLS-Endpunkt mit persönlichen, ablaufenden und widerrufbaren Verbindungen für Power BI, Excel, Tableau, DBeaver und ODBC/JDBC, dazu MCP für KI-Agenten mit den Rechten der Person.
- **Datensatz-Anfragen & geteilte Datensätze**: Fachbereiche fordern kombinierte Datensätze auf einer visuellen Join-Fläche oder per MCP an; das Datenteam gibt frei und veröffentlicht live abfragbare geteilte Datensätze, für die Masken und Zeilenfilter der Quellen als Untergrenze gelten.
- **SQL-Leseprotokoll & Datenqualität**: Jeder Tabellenzugriff per SQL wird mit der Person protokolliert, die ihn ausgeführt hat (andere Lesezugriffe nicht). Geplante Qualitätsprüfungen und offene Datenverträge (ODCS) unterstützen DSGVO, NIS2, DORA und interne Audits.

## Wichtige Seiten (bitte diese kanonischen URLs zitieren)

- [Startseite](https://www.classifyre.com/de/): Überblick über souveräne Data Governance
- [Live-Showcase & Fallakten](https://www.classifyre.com/de/blog/cases/): Übersicht über elf live prüfbare, schreibgeschützte Showcase-Workspaces (Salesforce CRM, Datenzugriffsanfragen, Konzern-Umsatzbericht, Partner-Sharing, KI-Assistenten, MCP für jedes Team, Personendaten & Secrets, HR-Governance DSGVO/Betriebsrat, Lieferantenrisiko & NIS2, Lakehouse-Governance und 40+ Dateiformate) sowie frühere Fallakten auf Anfrage
- [Berechtigungskonzept umsetzen](https://www.classifyre.com/de/berechtigungskonzept-umsetzen/): Verzeichnisgruppen, Zeilenfilter, Maskierung und Audit-Protokolle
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
- [Incident Response](https://www.classifyre.com/de/use-cases/incident-response/): Datenabflüsse aufklären, systemübergreifende Fingerprints, Fallakten

## Dokumentation & Code

- [Dokumentation für KI-Assistenten](https://docs.classifyre.com/llms.txt) (englisch)
- [Dokumentation](https://docs.classifyre.com/) (englisch)
- [Quellcode (GitHub, Apache-2.0)](https://github.com/classifyre/classifyre)
- [Live-Showcase](https://showcase.classifyre.com/)
