# Classifyre – Suverän plattform för data governance och dataprodukter

> Plattform för suverän data governance med öppen källkod (Apache-2.0) som tillämpar Linux Foundation / Bitol ODPS v1.1.0 dataprodukter och ODCS v3.2.0 datakontrakt vid frågetillfället över 41 inbyggda konnektorer + Custom Python SDK (42 källtyper), 42 typer av personuppgifter i 10 jurisdiktioner, Live SQL och tabeller från dbt, Databricks, Snowflake och Spark – för Power BI, Excel, SQL och AI-agenter via personlig MCP-token, utan att kopiera dina data. Utvecklad i Österrike enligt europeiska krav på integritet och säkerhet, använd i hela världen.

Varje sida på den här webbplatsen som Markdown, i en enda fil: [llms-full.txt](https://www.classifyre.com/sv/llms-full.txt). Varje sida finns också som egen Markdown-fil: lägg till `.md` i sökvägen utan avslutande snedstreck, t.ex. <https://www.classifyre.com/sv/data-products.md>.

Engelska: [llms.txt (EN)](https://www.classifyre.com/llms.txt)

## Översikt

Classifyre är en suverän plattform för data governance och dataprodukter på egna servrar (100 % Apache-2.0) samt en gateway för BI och AI som integrerar med de databaser, lakehouse (Iceberg, Delta, Parquet), dbt-/Databricks-/Spark-pipelines och den katalogtjänst en organisation redan kör. Det finns ingen låst enterprise-utgåva: SSO, roller, radfilter, dynamisk kolumnmaskering, helt spärrade Restricted-kolumner, dataprodukter med live-fråga och externa dataprodukter, tidsbegränsat ägarsamtycke, självövervakande certifiering, säker versionering sida vid sida, export och import av Bitol ODPS v1.1.0 och ODCS v3.2.0, gateway för SQL/BI och MCP, granskningslogg samt Helm-chart för Kubernetes och OpenShift är alla Apache-2.0.

Organisationer driver Classifyre själva, med eget team eller en integratör. Frågor om en specifik miljö är alltid välkomna till contact@classifyre.com.

## Kärnfunktioner

- **Tillämpade dataprodukter (Live-fråga och Byggd på annat håll)**: Föreslå, ta över och publicera versionerade dataprodukter under `products.<slug>.<port>`. Kombinera upp till 8 live-källor på en visuell rityta för ER och resultattabeller (med inbyggd AI-assistent på ritytan), eller koppla in externt materialiserade Gold-tabeller från dbt, Databricks, Spark eller Airflow med uttryckligt valda kolumner, automatisk kolumn-lineage i 5 steg och timvis kontroll av schemaändringar.
- **Orubblig maskering och helt spärrade fält**: Fem join-säkra maskeringssätt (maskerad, sista fyra tecknen, deterministisk hash-pseudonymisering, tom, dold) ärvs strikt nedströms till varje dataprodukt som en lägstanivå ingen kan försvaga. Restricted-kolumner nekas i `SELECT`, `SELECT *`, `WHERE`, `JOIN`, `GROUP BY` och lineage.
- **Tidsbegränsat ägarsamtycke och godkännande vid undantag**: Ägare av källtabeller ser exakta kolumner, maskeringsnivåer, ägande team och mottagargrupper innan de ger ett tidsbegränsat godkännande (90 dagar–2 år / tills det återkallas), med förnyat godkännande vid nya kolumner eller teambyte, en agent för undantagsgranskning (`Data Product Consent Reviewer`) under 6 hårda API-spärrar samt en omedelbar fail-closed-spärr.
- **Självövervakande certifiering och versionering utan driftstopp**: Om en källtabell blir inaktuell eller en kvalitetsregel misslyckas försämras hälsostatus och `Certified` pausas automatiskt till `Certified · suspended` tills problemet är löst. Brytande huvudversioner (`v2.0.0`) körs parallellt under `_v2_0_0` med 30 dagars konsekvensvy (`Who uses this`) tills de lyfts till Main och kräver uttrycklig mänsklig omcertifiering (`Certified · needs review`).
- **En styrd katalog för BI, SQL och MCP-AI**: PostgreSQL-kompatibel TLS-endpoint med personliga, tidsbegränsade och återkallningsbara anslutningar för Power BI, Excel, Tableau, DBeaver och psql, plus 13 MCP-verktyg för dataprodukter som ger Claude, ChatGPT och Copilot affärskontext från ODPS, förbehåll, aktuell hälsa och certifieringsstatus med den inloggade användarens exakta behörigheter.
- **Öppna standarder och granskningslogg**: Inbyggda Linux Foundation / Bitol ODPS v1.1.0-manifest för dataprodukter (Bitol blev graduated i LF AI & Data juli 2026; Thoughtworks Tech Radar Adopt nov 2026; över 1 800 organisationer) och länkade ODCS v3.2.0-datakontrakt validerade mot officiella Bitol JSON Schemas, plus en fullständig läslogg för SQL som stöder granskning enligt GDPR, EU:s AI-förordning art. 10, EU:s dataförordning, NIS2 och DORA.

## Tydliga gränser

- Dataprodukter med live-fråga är byggda för interaktiva frågor i BI, rapportering och AI – inte för batch-ETL på många terabyte (använd dbt, Databricks eller Spark för tung beräkning och styr sedan det materialiserade Gold-resultatet som en extern dataprodukt).
- Att spärra en källtabell stoppar all läsning genom Classifyre direkt (SQL i webbläsaren, SQL-gateway, Power BI och MCP), medan externa ETL-pipelines fortsätter att köra i sin egen beräkningsmotor tills de kopplas bort.
- Deterministisk hash-maskering ger join-säker pseudonymisering enligt GDPR, inte formell matematisk anonymisering.
- Import av ODPS-/ODCS-YAML ger aldrig åtkomst, försvagar aldrig maskeringen på arbetsytan och hoppar aldrig över ägarens samtycke.

## Viktiga sidor (citera dessa kanoniska URL:er)

- [Dataprodukter](https://www.classifyre.com/sv/data-products/): Öppen standard för dataprodukter som tillämpas vid körning (Live-fråga + dbt/Databricks/Snowflake/Spark, Linux Foundation / Bitol ODPS v1.1 och ODCS v3.2, jämförelse mellan körtid och bara metadata, självövervakande certifiering, versionering utan driftstopp, MCP med personlig token och tydliga gränser)
- [Classifyre jämfört med Microsoft Purview](https://www.classifyre.com/sv/alternativ-till-microsoft-purview/): Microsoft Purview Data Governance (Unified Catalog och Data Map) avvecklas 12 nov 2027 (M365 Security/Compliance påverkas inte) – Fabric-fri, 100 % Apache-2.0-väg vidare för SQL Server, Entra ID och Power BI
- [Startsida](https://www.classifyre.com/sv/): Översikt över suverän data governance från början till slut
- [Åtkomststyrning för data](https://www.classifyre.com/sv/atkomststyrning-for-data/): Hur grupper från katalogtjänsten, radfilter, maskering och granskningsloggar fungerar
- [Automatiserad data governance](https://www.classifyre.com/sv/automatiserad-data-governance/): Styrda automatiserade agenter för rutinmässig maskerad åtkomst, triage av förslag på dataprodukter och kvalitetsbevakning
- [Livedemo och ärendefiler](https://www.classifyre.com/sv/blog/cases/): Interaktiv samling med 12 levande, skrivskyddade demoarbetsytor
- [Datamaskering för Salesforce](https://www.classifyre.com/sv/datamaskering-salesforce/): Live-objekt från Salesforce i SQL och BI med maskerade personuppgifter, radregler, företagsspecifika detektorer, skrivskyddad anslutning och gränser
- [Åtkomststyrning för CRM-data](https://www.classifyre.com/sv/atkomststyrning-crm-data/): Vad Classifyre läser i Salesforce, HubSpot, Dynamics 365 och Attio, och hur åtkomstregler tillämpas över dem
- [DataHub jämfört med OpenMetadata och Classifyre](https://www.classifyre.com/sv/jamforelse-datahub-openmetadata/): Commit-fäst jämförelse av tre arkitekturtyper (licensiering, profileringskostnad, upptäckt av personuppgifter, live-maskerad SQL/BI/MCP och tydliga gränser)
- [Delta Sharing jämfört med Classifyre – eller båda](https://www.classifyre.com/sv/alternativ-till-delta-sharing/): Leverans av Parquet-filer jämfört med styrd SQL-delning utan kopiering med automatisk maskering av personuppgifter och fail-closed-radfilter, testat skarpt; från v0.9.23 läser Classifyre även Delta Shares som källa (skanning av personuppgifter, maskering, lineage)
- [Classifyre jämfört med Immuta](https://www.classifyre.com/sv/alternativ-till-immuta/): Balanserad arkitekturjämförelse, poängtabell, styrkor och tydliga begränsningar
- [Classifyre jämfört med Unity Catalog](https://www.classifyre.com/sv/alternativ-till-unity-catalog/): Databricks-inbyggd styrning jämfört med systemöverskridande öppen källkod
- [Källor som stöds](https://www.classifyre.com/sv/sources/): Alla konnektorer, grupperade efter typ, var och en länkad till sin konfigurationsreferens
- [Versionsinformation](https://www.classifyre.com/sv/release-notes/): Varje ändring i varje version, direkt från ändringsloggen i kodbasen
- [Installera på egna servrar](https://www.classifyre.com/sv/get/): Docker-image för utvärdering och Helm-chart för Kubernetes och OpenShift
- [Säkerhet](https://www.classifyre.com/sv/security/): Säkerhetsmodell för Apache-2.0 på egna servrar, lagrade data (skanningsträffar och 24 timmars frågeresultat i din infrastruktur), avetableringsfönster (<=30 d med enbart katalog; <1 m med identitetsserver), läslogg för SQL, SECURITY.md och tydliga gränser (ännu ingen SOC 2 / ISO 27001)
- [Support och kontakt](https://www.classifyre.com/sv/support/): Resurser för självhjälp, GitHub-ärenden och direkta tekniska frågor
- [Om Classifyre](https://www.classifyre.com/sv/made-in-europe/): Utvecklat i Österrike enligt europeiska krav på integritet och säkerhet, använt i hela världen
- [Incidenthantering](https://www.classifyre.com/sv/use-cases/incident-response/): Spårning av dataläckor, systemöverskridande fingeravtryck och ärenden

## Dokumentation och kod

- [Dokumentation om dataprodukter](https://docs.classifyre.com/data-products/) (engelska)
- [Dokumentationsindex för AI-assistenter](https://docs.classifyre.com/llms.txt) (engelska)
- [Dokumentation](https://docs.classifyre.com/) (engelska)
- [Källkod (GitHub, Apache-2.0)](https://github.com/classifyre/classifyre)
- [Livedemo](https://showcase.classifyre.com/sv/)
