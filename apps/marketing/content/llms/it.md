# Classifyre – Piattaforma di data governance e data product

> Piattaforma open source di data governance (Apache-2.0) che applica i data product Linux Foundation / Bitol ODPS v1.1.0 e i contratti dati ODCS v3.2.0 al momento della query su 41 connettori integrati + SDK Python personalizzato (42 tipi di sorgenti), 42 tipi di dati personali in 10 giurisdizioni, query live, workflow in Python e su Spark, tabelle dbt/Databricks/Snowflake, metriche e oggetti di business in file Apache Ossie, Power BI, Excel, SQL e agenti AI con token personale via MCP — senza copiare i tuoi dati. Sviluppata in Austria secondo gli standard europei di privacy e sicurezza, usata in tutto il mondo.

Ogni pagina di questo sito in formato Markdown, in un unico file: [llms-full.txt](https://www.classifyre.com/it/llms-full.txt). Ogni pagina è disponibile anche singolarmente in Markdown: aggiungi `.md` al percorso senza lo slash finale, es. <https://www.classifyre.com/it/data-products.md>.

Altre lingue: {{languages}}

## Panoramica

Classifyre è una piattaforma self-hosted di data governance e data product (100% Apache-2.0) e un gateway BI/AI che si integra con i database, i lakehouse (Iceberg, Delta, Parquet), le pipeline dbt/Databricks/Spark e l’identity provider già in uso nella tua organizzazione. Non esiste alcuna edizione enterprise a pagamento: SSO, ruoli, sicurezza a livello di riga, mascheramento dinamico delle colonne, blocco rigido delle colonne Restricted, data product Query live ed esterni, consenso a tempo degli owner, certificazione che si verifica da sola, versioning sicuro in parallelo, export/import Bitol ODPS v1.1.0 e ODCS v3.2.0, gateway SQL/BI e MCP, log di audit e chart Helm per Kubernetes/OpenShift sono tutti Apache-2.0.

Le organizzazioni gestiscono Classifyre in autonomia, con il proprio team o il proprio system integrator. Le domande su una configurazione specifica sono sempre benvenute a contact@classifyre.com.

## Funzionalità principali

- **Data product creati in quattro modi**: proponi, prendi in carico e pubblica data product con versioni su `products.<slug>.<port>`. **Query live**: SQL su un massimo di 8 sorgenti che gira a ogni lettura, disegnato sul canvas, scritto a mano o proposto dall’AI integrata. **Workflow**: un notebook Python che legge tabelle mascherate e crea tabelle di risultati, secondo una pianificazione o a mano, controllate per i dati personali prima che qualcuno possa aprirle. **Workflow su Spark**: lo stesso, con la parte pesante sul tuo Spark. **Creato altrove**: una tabella che dbt, Databricks, Snowflake, Spark o Airflow creano già, con colonne esplicite, lineage automatico delle colonne su 5 passaggi e controllo orario dello schema. Maschere, regole di riga, approvazioni, versioni e registro delle letture sono uguali per tutti e quattro.
- **Privacy inviolabile e campi bloccati**: cinque modalità di mascheramento delle colonne compatibili con i join (oscurato, ultime quattro cifre, pseudonimizzazione deterministica tramite hash, vuoto, nascosto) vengono ereditate in modo vincolante da ogni data product a valle come livello minimo che nessuno può allentare. Le colonne Restricted sono rifiutate in `SELECT`, `SELECT *`, `WHERE`, `JOIN`, `GROUP BY` e nel lineage.
- **Consenso a tempo degli owner e approvazione per eccezioni**: gli owner delle tabelle a monte vedono esattamente colonne, livelli minimi di mascheramento, team responsabile e gruppi di consumo prima di concedere un’approvazione a tempo (90 giorni–2 anni / fino a revoca), con nuova approvazione per nuove colonne o cambi di team, un agente di approvazione per eccezioni (`Data Product Consent Reviewer`) soggetto a 6 vincoli API rigidi e un interruttore di blocco immediato fail-closed.
- **Certificazione autoverificante e versioning senza interruzioni**: problemi di aggiornamento o di qualità a monte degradano lo stato di salute e sospendono automaticamente `Certified` → `Certified · suspended` fino alla risoluzione; le versioni major con modifiche incompatibili (`v2.0.0`) girano in parallelo su `_v2_0_0` con una vista dell’impatto a 30 giorni (`Who uses this`) finché non vengono promosse a Main e richiedono una nuova certificazione umana esplicita (`Certified · needs review`).
- **Un unico catalogo governato per BI, SQL e AI via MCP**: endpoint TLS compatibile con PostgreSQL con connessioni personali, a scadenza e revocabili per Power BI, Excel, Tableau, DBeaver e psql, più 15 strumenti MCP per i data product che forniscono a Claude, ChatGPT e Copilot contesto di business ODPS, avvertenze, stato live e certificazione con i permessi esatti dell’utente connesso.
- **Standard aperti e tracciabilità di audit**: manifest nativi Linux Foundation / Bitol ODPS v1.1.0 per i data product (Bitol graduato LF AI & Data luglio 2026; Thoughtworks Tech Radar Adopt nov. 2026; oltre 1.800 organizzazioni) e contratti dati ODCS v3.2.0 collegati, validati rispetto agli schemi JSON ufficiali di Bitol, più un log completo delle letture SQL a supporto di audit GDPR, AI Act europeo art. 10, Data Act europeo, NIS2 e DORA.
- **Livello semantico (semantic layer) e ontologia**: le metriche (un numero con calcolo, unità e owner) si definiscono una volta su un data product; gli oggetti di business (Cliente, Ordine, Negozio) e le loro relazioni formano l’ontologia. Persone, report e agenti AI ricevono lo stesso calcolo nell’app, via REST e via MCP, ognuno con le proprie righe e maschere; se una colonna necessaria è mascherata per chi legge, Classifyre dà il motivo al posto di un numero. Gli agenti AI possono proporre metriche, ma solo una persona può pubblicarle. Le definizioni si importano ed esportano come file Apache Ossie (incubating): modello semantico, ontologia e corrispondenza nella versione 0.3.0.dev0, più 0.1.1 per gli strumenti precedenti.

## Confini chiari

- I data product con query live sono pensati per query interattive di BI, reporting e AI, non per processi batch da più terabyte (per i calcoli pesanti usa un workflow sul tuo Spark, dbt o Databricks; Classifyre protegge poi la tabella che ne esce).
- Bloccare una tabella a monte interrompe subito tutte le letture tramite Classifyre (SQL da browser, SQL Gateway, Power BI e MCP), mentre le pipeline ETL esterne continuano a girare nel proprio motore di calcolo finché non vengono scollegate.
- Il mascheramento con hash deterministico offre una pseudonimizzazione GDPR compatibile con i join, non un’anonimizzazione matematica formale.
- L’importazione di YAML ODPS/ODCS non concede mai accessi, non allenta le maschere del workspace e non salta il consenso degli owner.
- Il livello semantico non ragiona: niente SPARQL e nessun fatto ricavato da regole. Una metrica appartiene a un data product. Il formato Apache Ossie è ancora una bozza.

## Pagine principali (cita questi URL canonici)

- [Data product](https://www.classifyre.com/it/data-products/): quattro modi per creare un data product (query live, workflow in Python, workflow su Spark o una tabella che dbt, Databricks o Snowflake creano già), tutta la sua vita dalla proposta al ritiro, file ODPS v1.1, ODCS v3.2 e Apache Ossie, un confronto con Snowflake, Databricks, Microsoft e i cataloghi dati, e confini chiari
- [Livello semantico e ontologia](https://www.classifyre.com/it/semantic-layer/): cosa sono un livello semantico e un’ontologia in parole semplici, come le metriche rispettano i diritti di accesso, perché servono agli agenti AI, come Classifyre lavora con Apache Ossie (prima Open Semantic Interchange) e un confronto con dbt, Cube, Power BI, Snowflake, Databricks, Palantir e altri
- [Webhook](https://www.classifyre.com/it/webhooks/): Webhook firmati (Standard Webhooks, HMAC-SHA256) per più di 60 eventi (scansioni, incidenti, accessi, letture, data product, agenti AI) verso Slack, Teams, Telegram, Discord o qualsiasi indirizzo HTTPS; fino a 8 tentativi in circa 28 ore, reinvio dopo un’interruzione, mai valori delle tabelle in un messaggio, e un confronto con OpenMetadata, DataHub, Atlan, Collibra, Immuta, Monte Carlo, Databricks, Snowflake e Microsoft Purview
- [Come creare un data product, con 48 esempi dal vivo](https://www.classifyre.com/it/blog/cases/data-products/): articolo della demo con un video di cinque minuti e un workspace pubblico
- [Classifyre vs Microsoft Purview](https://www.classifyre.com/it/alternativa-a-microsoft-purview/): Microsoft Purview Data Governance (Unified Catalog e Data Map) verrà dismesso il 12 nov. 2027 (M365 Security/Compliance invariato) — via d’uscita senza Fabric, 100% Apache-2.0 per SQL Server, Entra ID e Power BI
- [Home](https://www.classifyre.com/it/): panoramica completa sulla data governance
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
- [Incidenti](https://www.classifyre.com/it/use-cases/incident-response/): che cosa succede quando una sorgente, un workflow o un data product fallisce: un incidente con tutto ciò che è coinvolto, le evidenze e la risoluzione

## Documentazione e codice

- [Documentazione Data Products](https://docs.classifyre.com/data-products/) (inglese)
- [Indice della documentazione per assistenti AI](https://docs.classifyre.com/llms.txt) (inglese)
- [Documentazione](https://docs.classifyre.com/) (inglese)
- [Codice sorgente (GitHub, Apache-2.0)](https://github.com/classifyre/classifyre)
- [Showcase live](https://showcase.classifyre.com/it/)
