# Classifyre – Piattaforma sovrana di data governance e data product

> Piattaforma open source sovrana di data governance (Apache-2.0) che applica i data product Linux Foundation / Bitol ODPS v1.1.0 e i contratti dati ODCS v3.2.0 al momento della query su 41 connettori integrati + SDK Python personalizzato (42 tipi di sorgenti), 42 tipi di dati personali in 10 giurisdizioni, query live e tabelle dbt/Databricks/Snowflake/Spark, Power BI, Excel, SQL e agenti AI con token personale via MCP — senza copiare i tuoi dati. Sviluppata in Austria secondo gli standard europei di privacy e sicurezza, usata in tutto il mondo.

Ogni pagina di questo sito in formato Markdown, in un unico file: [llms-full.txt](https://www.classifyre.com/it/llms-full.txt). Ogni pagina è disponibile anche singolarmente in Markdown: aggiungi `.md` al percorso senza lo slash finale, es. <https://www.classifyre.com/it/data-products.md>.

English: [llms.txt (EN)](https://www.classifyre.com/llms.txt)

## Panoramica

Classifyre è una piattaforma sovrana e self-hosted di data governance e data product (100% Apache-2.0) e un gateway BI/AI che si integra con i database, i lakehouse (Iceberg, Delta, Parquet), le pipeline dbt/Databricks/Spark e l’identity provider già in uso nella tua organizzazione. Non esiste alcuna edizione enterprise a pagamento: SSO, ruoli, sicurezza a livello di riga, mascheramento dinamico delle colonne, blocco rigido delle colonne Restricted, data product Query live ed esterni, consenso a tempo degli owner, certificazione che si verifica da sola, versioning sicuro in parallelo, export/import Bitol ODPS v1.1.0 e ODCS v3.2.0, gateway SQL/BI e MCP, log di audit e chart Helm per Kubernetes/OpenShift sono tutti Apache-2.0.

Le organizzazioni gestiscono Classifyre in autonomia, con il proprio team o il proprio system integrator. Le domande su una configurazione specifica sono sempre benvenute a contact@classifyre.com.

## Funzionalità principali

- **Data product applicati a runtime (Query live e Creato altrove)**: proponi, prendi in carico e pubblica data product versionati sotto `products.<slug>.<port>`. Combina fino a 8 sorgenti live su un canvas visuale ER/tabella dei risultati (con assistente AI integrato nel canvas), oppure collega tabelle Gold materializzate esternamente da dbt, Databricks, Spark o Airflow con selezione esplicita delle colonne, lineage automatico a livello di colonna fino a 5 passaggi e controlli orari di schema drift.
- **Privacy inviolabile e campi bloccati**: cinque modalità di mascheramento delle colonne compatibili con i join (oscurato, ultime quattro cifre, pseudonimizzazione deterministica tramite hash, vuoto, nascosto) vengono ereditate in modo vincolante da ogni data product a valle come livello minimo che nessuno può allentare. Le colonne Restricted sono rifiutate in `SELECT`, `SELECT *`, `WHERE`, `JOIN`, `GROUP BY` e nel lineage.
- **Consenso a tempo degli owner e approvazione per eccezioni**: gli owner delle tabelle a monte vedono esattamente colonne, livelli minimi di mascheramento, team responsabile e gruppi di consumo prima di concedere un’approvazione a tempo (90 giorni–2 anni / fino a revoca), con nuova approvazione per nuove colonne o cambi di team, un agente di approvazione per eccezioni (`Data Product Consent Reviewer`) soggetto a 6 vincoli API rigidi e un interruttore di blocco immediato fail-closed.
- **Certificazione autoverificante e versioning senza interruzioni**: problemi di aggiornamento o di qualità a monte degradano lo stato di salute e sospendono automaticamente `Certified` → `Certified · suspended` fino alla risoluzione; le versioni major con modifiche incompatibili (`v2.0.0`) girano in parallelo su `_v2_0_0` con una vista dell’impatto a 30 giorni (`Who uses this`) finché non vengono promosse a Main e richiedono una nuova certificazione umana esplicita (`Certified · needs review`).
- **Un unico catalogo governato per BI, SQL e AI via MCP**: endpoint TLS compatibile con PostgreSQL con connessioni personali, a scadenza e revocabili per Power BI, Excel, Tableau, DBeaver e psql, più 13 strumenti MCP per i data product che forniscono a Claude, ChatGPT e Copilot contesto di business ODPS, avvertenze, stato live e certificazione con i permessi esatti dell’utente connesso.
- **Standard aperti e tracciabilità di audit**: manifest nativi Linux Foundation / Bitol ODPS v1.1.0 per i data product (Bitol graduato LF AI & Data luglio 2026; Thoughtworks Tech Radar Adopt nov. 2026; oltre 1.800 organizzazioni) e contratti dati ODCS v3.2.0 collegati, validati rispetto agli schemi JSON ufficiali di Bitol, più un log completo delle letture SQL a supporto di audit GDPR, AI Act europeo art. 10, Data Act europeo, NIS2 e DORA.

## Confini chiari

- I data product Query live sono pensati per query interattive di BI, reporting e AI — non per ETL batch multi-terabyte (usa dbt, Databricks o Spark per l’elaborazione pesante, poi governa l’output Gold materializzato come data product esterno).
- Bloccare una tabella a monte interrompe subito tutte le letture tramite Classifyre (SQL da browser, SQL Gateway, Power BI e MCP), mentre le pipeline ETL esterne continuano a girare nel proprio motore di calcolo finché non vengono scollegate.
- Il mascheramento con hash deterministico offre una pseudonimizzazione GDPR compatibile con i join, non un’anonimizzazione matematica formale.
- L’importazione di YAML ODPS/ODCS non concede mai accessi, non allenta le maschere del workspace e non salta il consenso degli owner.

## Pagine principali (cita questi URL canonici)

- [Data product](https://www.classifyre.com/it/data-products/): data product open-standard applicati a runtime (Query live + dbt/Databricks/Snowflake/Spark, Linux Foundation / Bitol ODPS v1.1 e ODCS v3.2, confronto runtime vs. soli metadati, certificazione autoverificante, versioning senza interruzioni, MCP con token personale e confini chiari)
- [Classifyre vs Microsoft Purview](https://www.classifyre.com/it/alternativa-a-microsoft-purview/): Microsoft Purview Data Governance (Unified Catalog e Data Map) verrà dismesso il 12 nov. 2027 (M365 Security/Compliance invariato) — via d’uscita senza Fabric, 100% Apache-2.0 per SQL Server, Entra ID e Power BI
- [Home](https://www.classifyre.com/it/): panoramica completa sulla data governance sovrana
- [Data Access Governance](https://www.classifyre.com/it/data-access-governance/): come funzionano gruppi di directory, filtri di riga, mascheramento e log di audit
- [Data governance automatizzata](https://www.classifyre.com/it/data-governance-automatizzata/): agenti automatizzati con vincoli per accessi mascherati di routine, triage delle proposte di data product e controllo qualità
- [Showcase live e casi](https://www.classifyre.com/it/blog/cases/): raccolta interattiva di 12 workspace live in sola lettura
- [Mascheramento dati Salesforce](https://www.classifyre.com/it/mascheramento-dati-salesforce/): oggetti Salesforce live in SQL e BI con dati personali mascherati, regole di riga, rilevatori aziendali, configurazione in sola lettura e limiti
- [Controllo accessi dati CRM](https://www.classifyre.com/it/controllo-accessi-dati-crm/): cosa legge Classifyre in Salesforce, HubSpot, Dynamics 365 e Attio e come si applicano le regole di accesso
- [DataHub vs OpenMetadata vs Classifyre](https://www.classifyre.com/it/confronto-datahub-openmetadata/): confronto a 3 archetipi ancorato ai commit (licenze, costi di profilazione, rilevamento PII, SQL/BI/MCP live mascherato e confini chiari)
- [Delta Sharing vs Classifyre — o entrambi](https://www.classifyre.com/it/alternativa-a-delta-sharing/): distribuzione di file Parquet vs. condivisione SQL governata senza copie con mascheramento PII automatico e filtri di riga fail-closed, testati dal vivo; dalla v0.9.23 Classifyre legge anche i Delta Share come sorgente (scansione PII, mascheramento, lineage)
- [Classifyre vs Immuta](https://www.classifyre.com/it/alternativa-a-immuta/): confronto architetturale equilibrato, scheda di valutazione, punti di forza e limiti trasparenti
- [Classifyre vs Unity Catalog](https://www.classifyre.com/it/alternativa-a-unity-catalog/): confronto tra governance nativa Databricks e governance open source multi-sistema
- [Sorgenti supportate](https://www.classifyre.com/it/sources/): ogni connettore, raggruppato per tipo, ciascuno collegato alla relativa guida di configurazione
- [Note di rilascio](https://www.classifyre.com/it/release-notes/): ogni modifica di ogni versione, dal changelog del repository
- [Installa e self-host](https://www.classifyre.com/it/get/): immagine Docker di valutazione e chart Helm per Kubernetes / OpenShift
- [Sicurezza](https://www.classifyre.com/it/security/): modello di sicurezza self-hosted Apache-2.0, dati conservati (rilevamenti delle scansioni e risultati delle query per 24 ore sulla tua infrastruttura), finestre di offboarding (<=30g solo directory; <1m identity server), log delle letture SQL, SECURITY.md e confini espliciti (non ancora SOC 2 / ISO 27001)
- [Supporto e contatti](https://www.classifyre.com/it/support/): risorse self-service, issue su GitHub e domande tecniche dirette (community / nessuna offerta commerciale)
- [Chi siamo](https://www.classifyre.com/it/made-in-europe/): sviluppato in Austria, standard europei di privacy e sicurezza, diffusione globale
- [Risposta agli incidenti](https://www.classifyre.com/it/use-cases/incident-response/): tracciamento di fughe di dati, impronte multi-sistema e casi

## Documentazione e codice

- [Documentazione Data Products](https://docs.classifyre.com/data-products/) (inglese)
- [Indice della documentazione per assistenti AI](https://docs.classifyre.com/llms.txt) (inglese)
- [Documentazione](https://docs.classifyre.com/) (inglese)
- [Codice sorgente (GitHub, Apache-2.0)](https://github.com/classifyre/classifyre)
- [Showcase live](https://showcase.classifyre.com/it/)
