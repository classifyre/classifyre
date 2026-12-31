# Classifyre – Plattform för data governance och dataprodukter

> Plattform för data governance med öppen källkod (Apache-2.0) som tillämpar Linux Foundation / Bitol ODPS v1.1.0 dataprodukter och ODCS v3.2.0 datakontrakt vid frågetillfället över 41 inbyggda konnektorer + Custom Python SDK (42 källtyper), 42 typer av personuppgifter i 10 jurisdiktioner, live-frågor, arbetsflöden i Python och på Spark, tabeller från dbt, Databricks och Snowflake samt nyckeltal och affärsobjekt i Apache Ossie-filer – för Power BI, Excel, SQL och AI-agenter via personlig MCP-token, utan att kopiera dina data. Utvecklad i Österrike enligt europeiska krav på integritet och säkerhet, använd i hela världen.

Varje sida på den här webbplatsen som Markdown, i en enda fil: [llms-full.txt](https://www.classifyre.com/sv/llms-full.txt). Varje sida finns också som egen Markdown-fil: lägg till `.md` i sökvägen utan avslutande snedstreck, t.ex. <https://www.classifyre.com/sv/data-products.md>.

Andra språk: {{languages}}

## Översikt

Classifyre är en plattform för data governance och dataprodukter på egna servrar (100 % Apache-2.0) samt en gateway för BI och AI som integrerar med de databaser, lakehouse (Iceberg, Delta, Parquet), dbt-/Databricks-/Spark-pipelines och den katalogtjänst en organisation redan kör. Det finns ingen låst enterprise-utgåva: SSO, roller, radfilter, dynamisk kolumnmaskering, helt spärrade Restricted-kolumner, dataprodukter med live-fråga och externa dataprodukter, tidsbegränsat ägarsamtycke, självövervakande certifiering, säker versionering sida vid sida, export och import av Bitol ODPS v1.1.0 och ODCS v3.2.0, gateway för SQL/BI och MCP, granskningslogg samt Helm-chart för Kubernetes och OpenShift är alla Apache-2.0.

Organisationer driver Classifyre själva, med eget team eller en integratör. Frågor om en specifik miljö är alltid välkomna till contact@classifyre.com.

## Kärnfunktioner

- **Dataprodukter byggda på fyra sätt**: Föreslå, ta över och publicera dataprodukter med versioner på `products.<slug>.<port>`. **Live-fråga**: SQL över upp till 8 källor som körs vid varje läsning, ritad på ritytan, skriven för hand eller föreslagen av den inbyggda AI:n. **Arbetsflöde**: en Python-notebook som läser maskerade tabeller och bygger resultattabeller, enligt tidsschema eller för hand, kontrollerade för personuppgifter innan någon kan öppna dem. **Arbetsflöde på Spark**: samma sak, med den tunga delen på din egen Spark. **Byggd på annat håll**: en tabell som dbt, Databricks, Snowflake, Spark eller Airflow redan bygger, med uttryckliga kolumner, automatisk kolumnhärkomst i 5 steg och kontroll av schemat varje timme. Masker, radregler, godkännanden, versioner och läsloggen är lika för alla fyra.
- **Orubblig maskering och helt spärrade fält**: Fem join-säkra maskeringssätt (maskerad, sista fyra tecknen, deterministisk hash-pseudonymisering, tom, dold) ärvs strikt nedströms till varje dataprodukt som en lägstanivå ingen kan försvaga. Restricted-kolumner nekas i `SELECT`, `SELECT *`, `WHERE`, `JOIN`, `GROUP BY` och lineage.
- **Tidsbegränsat ägarsamtycke och godkännande vid undantag**: Ägare av källtabeller ser exakta kolumner, maskeringsnivåer, ägande team och mottagargrupper innan de ger ett tidsbegränsat godkännande (90 dagar–2 år / tills det återkallas), med förnyat godkännande vid nya kolumner eller teambyte, en agent för undantagsgranskning (`Data Product Consent Reviewer`) under 6 hårda API-spärrar samt en omedelbar fail-closed-spärr.
- **Självövervakande certifiering och versionering utan driftstopp**: Om en källtabell blir inaktuell eller en kvalitetsregel misslyckas försämras hälsostatus och `Certified` pausas automatiskt till `Certified · suspended` tills problemet är löst. Brytande huvudversioner (`v2.0.0`) körs parallellt under `_v2_0_0` med 30 dagars konsekvensvy (`Who uses this`) tills de lyfts till Main och kräver uttrycklig mänsklig omcertifiering (`Certified · needs review`).
- **En styrd katalog för BI, SQL och MCP-AI**: PostgreSQL-kompatibel TLS-endpoint med personliga, tidsbegränsade och återkallningsbara anslutningar för Power BI, Excel, Tableau, DBeaver och psql, plus 15 MCP-verktyg för dataprodukter som ger Claude, ChatGPT och Copilot affärskontext från ODPS, förbehåll, aktuell hälsa och certifieringsstatus med den inloggade användarens exakta behörigheter.
- **Öppna standarder och granskningslogg**: Inbyggda Linux Foundation / Bitol ODPS v1.1.0-manifest för dataprodukter (Bitol blev graduated i LF AI & Data juli 2026; Thoughtworks Tech Radar Adopt nov 2026; över 1 800 organisationer) och länkade ODCS v3.2.0-datakontrakt validerade mot officiella Bitol JSON Schemas, plus en fullständig läslogg för SQL som stöder granskning enligt GDPR, EU:s AI-förordning art. 10, EU:s dataförordning, NIS2 och DORA.
- **Semantiskt lager och ontologi**: Nyckeltal (en siffra med beräkning, enhet och ägare) definieras en gång på en dataprodukt; affärsobjekt (Kund, Beställning, Butik) och deras relationer bildar ontologin. Människor, rapporter och AI-agenter får samma beräkning i appen, via REST och via MCP, var och en med sina egna rader och masker. Är en kolumn som behövs maskerad för läsaren ger Classifyre orsaken i stället för en siffra. AI-agenter kan föreslå nyckeltal, men bara en människa kan publicera dem. Definitionerna importeras och exporteras som Apache Ossie-filer (incubating): semantisk modell, ontologi och mappning i version 0.3.0.dev0, samt 0.1.1 för äldre verktyg.

## Tydliga gränser

- Dataprodukter med live-fråga är byggda för interaktiva frågor i BI, rapportering och AI, inte för batchjobb på många terabyte (använd ett arbetsflöde på din egen Spark, dbt eller Databricks för tung beräkning; Classifyre skyddar sedan tabellen som kommer ut).
- Att spärra en källtabell stoppar all läsning genom Classifyre direkt (SQL i webbläsaren, SQL-gateway, Power BI och MCP), medan externa ETL-pipelines fortsätter att köra i sin egen beräkningsmotor tills de kopplas bort.
- Deterministisk hash-maskering ger join-säker pseudonymisering enligt GDPR, inte formell matematisk anonymisering.
- Import av ODPS-/ODCS-YAML ger aldrig åtkomst, försvagar aldrig maskeringen på arbetsytan och hoppar aldrig över ägarens samtycke.
- Det semantiska lagret drar inga slutsatser: ingen SPARQL och inga fakta som härleds ur regler. Ett nyckeltal hör till en dataprodukt. Formatet Apache Ossie är fortfarande ett utkast.

## Viktiga sidor (citera dessa kanoniska URL:er)

- [Dataprodukter](https://www.classifyre.com/sv/data-products/): Fyra sätt att bygga en dataprodukt (live-fråga, arbetsflöde i Python, arbetsflöde på Spark eller en tabell som dbt, Databricks eller Snowflake redan bygger), hela livet från förslag till avveckling, filer enligt ODPS v1.1, ODCS v3.2 och Apache Ossie, en jämförelse med Snowflake, Databricks, Microsoft och datakataloger, och tydliga gränser
- [Semantiskt lager och ontologi](https://www.classifyre.com/sv/semantic-layer/): Vad ett semantiskt lager och en ontologi är, enkelt förklarat, hur nyckeltal följer åtkomsträttigheter, varför AI-agenter behöver dem, hur Classifyre arbetar med Apache Ossie (tidigare Open Semantic Interchange), och en jämförelse med dbt, Cube, Power BI, Snowflake, Databricks, Palantir och andra
- [Webhooks](https://www.classifyre.com/sv/webhooks/): Signerade webhooks (Standard Webhooks, HMAC-SHA256) för mer än 60 händelser (skanningar, incidenter, åtkomst, läsningar, dataprodukter, AI-agenter) till Slack, Teams, Telegram, Discord eller valfri HTTPS-adress; upp till 8 försök under ungefär 28 timmar, omsändning efter ett avbrott, aldrig värden från tabeller i ett meddelande, och en jämförelse med OpenMetadata, DataHub, Atlan, Collibra, Immuta, Monte Carlo, Databricks, Snowflake och Microsoft Purview
- [Så bygger du en dataprodukt, med 48 exempel att öppna](https://www.classifyre.com/sv/blog/cases/data-products/): Artikel i livedemon med en film på fem minuter och en offentlig arbetsyta
- [Classifyre jämfört med Microsoft Purview](https://www.classifyre.com/sv/alternativ-till-microsoft-purview/): Microsoft Purview Data Governance (Unified Catalog och Data Map) avvecklas 12 nov 2027 (M365 Security/Compliance påverkas inte) – Fabric-fri, 100 % Apache-2.0-väg vidare för SQL Server, Entra ID och Power BI
- [Startsida](https://www.classifyre.com/sv/): Översikt över data governance från början till slut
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
- [Incidenter](https://www.classifyre.com/sv/use-cases/incident-response/): Vad som händer när en källa, ett arbetsflöde eller en dataprodukt slutar fungera: en incident med allt som berörs, bevisen och lösningen

## Dokumentation och kod

- [Dokumentation om dataprodukter](https://docs.classifyre.com/data-products/) (engelska)
- [Dokumentationsindex för AI-assistenter](https://docs.classifyre.com/llms.txt) (engelska)
- [Dokumentation](https://docs.classifyre.com/) (engelska)
- [Källkod (GitHub, Apache-2.0)](https://github.com/classifyre/classifyre)
- [Livedemo](https://showcase.classifyre.com/sv/)
