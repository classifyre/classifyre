# Classifyre – Suwerenna platforma data governance i produktów danych

> Suwerenna platforma data governance open source (Apache-2.0), która egzekwuje standardy Linux Foundation / Bitol ODPS v1.1.0 (produkty danych) i ODCS v3.2.0 (kontrakty danych) w czasie zapytania w 41 wbudowanych konektorach + własnym Python SDK (42 typy źródeł), dla 42 typów danych osobowych w 10 jurysdykcjach, zapytań na żywo oraz tabel z dbt, Databricks, Snowflake i Spark – dla Power BI, Excela, SQL i agentów AI z osobistym tokenem MCP, bez kopiowania danych. Tworzone w Austrii według europejskich standardów prywatności i bezpieczeństwa, wdrażane na całym świecie.

Wszystkie strony tego serwisu jako Markdown w jednym pliku: [llms-full.txt](https://www.classifyre.com/pl/llms-full.txt). Każda strona jest też dostępna osobno jako Markdown: dodaj `.md` do jej ścieżki bez końcowego ukośnika, np. <https://www.classifyre.com/pl/data-products.md>.

English: [llms.txt (EN)](https://www.classifyre.com/llms.txt)

## Przegląd

Classifyre to suwerenna, self-hosted platforma data governance i produktów danych (100% Apache-2.0) oraz brama BI/AI, która integruje się z bazami danych, lakehouse’ami (Iceberg, Delta, Parquet), pipeline’ami dbt/Databricks/Spark i dostawcą tożsamości, z których organizacja już korzysta. Nie ma płatnej edycji enterprise: SSO, role, filtry wierszy, dynamiczne maskowanie kolumn, twarda blokada kolumn Zastrzeżone, produkty danych z zapytaniem na żywo i zewnętrzne, czasowa zgoda właściciela, samopilnująca się certyfikacja, bezpieczne wersjonowanie równoległe, eksport i import Bitol ODPS v1.1.0 i ODCS v3.2.0, brama SQL/BI i MCP, log audytowy oraz chart Helm dla Kubernetes/OpenShift są w całości na licencji Apache-2.0.

Organizacje uruchamiają Classifyre samodzielnie, z własnym zespołem lub integratorem. Pytania dotyczące konkretnego środowiska można kierować na adres contact@classifyre.com.

## Główne możliwości

- **Egzekwowane produkty danych (Zapytanie na żywo i Zbudowany gdzie indziej)**: Proponuj, przejmuj i publikuj wersjonowane produkty danych pod `products.<slug>.<port>`. Łącz do 8 źródeł na żywo na wizualnej kanwie ER/tabeli wynikowej (z wbudowanym asystentem AI) albo podpinaj zmaterializowane tabele Gold z dbt, Databricks, Spark lub Airflow z jawnym wyborem kolumn, automatycznym lineage kolumn do 5 kroków wstecz i cogodzinną kontrolą zmian schematu.
- **Nieobniżalna prywatność i twarda blokada pól**: Pięć trybów maskowania kolumn niepsujących joinów (zaciemnienie, ostatnie cztery znaki, deterministyczna pseudonimizacja hashem, pusta wartość, ukrycie) dziedziczy się na każdy produkt danych jako minimalny poziom, którego nikt nie może osłabić. Kolumny Zastrzeżone są blokowane w `SELECT`, `SELECT *`, `WHERE`, `JOIN`, `GROUP BY` i lineage.
- **Czasowa zgoda właściciela i zatwierdzanie przez wyjątki**: Właściciele tabel źródłowych widzą dokładne kolumny, minimalny poziom maskowania, zespół utrzymujący i grupy odbiorców przed udzieleniem czasowej zgody (90 dni – 2 lata / do odwołania), z ponownym zatwierdzaniem przy nowych kolumnach lub zmianie zespołu, opcjonalnym agentem (`Data Product Consent Reviewer`) pod 6 twardymi zabezpieczeniami API oraz natychmiastowym wyłącznikiem fail-closed.
- **Samopilnująca się certyfikacja i wersjonowanie bez przestojów**: Problemy ze świeżością lub jakością w źródle obniżają stan produktu i automatycznie zawieszają `Certified` → `Certified · suspended` do czasu naprawy; wersje ze zmianami niezgodnymi wstecz (`v2.0.0`) działają równolegle pod `_v2_0_0` z 30-dniowym widokiem wpływu (`Who uses this`) do czasu promocji na Main i wymagają jawnej ponownej certyfikacji przez człowieka (`Certified · needs review`).
- **Jeden kontrolowany katalog dla BI, SQL i AI przez MCP**: Endpoint TLS zgodny z PostgreSQL z osobistymi, wygasającymi i odwoływalnymi połączeniami dla Power BI, Excela, Tableau, DBeaver i psql oraz 13 narzędzi MCP dla produktów danych, które przekazują Claude, ChatGPT i Copilotowi kontekst biznesowy ODPS, zastrzeżenia, bieżący stan i status certyfikacji z dokładnymi uprawnieniami zalogowanego użytkownika.
- **Otwarte standardy i ślad audytowy**: Natywne manifesty Linux Foundation / Bitol ODPS v1.1.0 (Bitol ukończył inkubację w LF AI & Data w lipcu 2026; Thoughtworks Tech Radar Adopt w listopadzie 2026; ponad 1 800 organizacji) i powiązane kontrakty danych ODCS v3.2.0 walidowane względem oficjalnych schematów JSON Bitol oraz pełny log odczytów SQL wspierający audyty RODO, unijnego AI Act (art. 10), EU Data Act, NIS2 i DORA.

## Uczciwe granice

- Produkty danych z zapytaniem na żywo są przeznaczone do interaktywnych zapytań BI, raportowania i AI – nie do wieloterabajtowego wsadowego ETL (ciężkie obliczenia zostaw w dbt, Databricks lub Spark, a zmaterializowany wynik Gold obejmij kontrolą jako zewnętrzny produkt danych).
- Zablokowanie tabeli źródłowej natychmiast zatrzymuje wszystkie odczyty przez Classifyre (SQL w przeglądarce, brama SQL, Power BI i MCP), natomiast zewnętrzne pipeline’y ETL nadal działają we własnym silniku obliczeniowym do czasu ich odłączenia.
- Deterministyczne maskowanie hashem zapewnia pseudonimizację zgodną z RODO niepsującą joinów, ale nie jest formalną matematyczną anonimizacją.
- Import YAML ODPS/ODCS nigdy nie nadaje dostępu, nie osłabia maskowania w obszarze roboczym ani nie pomija zgody właściciela.

## Najważniejsze strony (cytuj te kanoniczne adresy URL)

- [Produkty danych](https://www.classifyre.com/pl/data-products/): Otwarte, egzekwowane w czasie wykonania produkty danych (Zapytanie na żywo + dbt/Databricks/Snowflake/Spark, Linux Foundation / Bitol ODPS v1.1 i ODCS v3.2, porównanie egzekwowania w czasie wykonania z samym katalogiem metadanych, samopilnująca się certyfikacja, wersjonowanie bez przestojów, MCP z osobistym tokenem i uczciwe granice)
- [Classifyre vs Microsoft Purview](https://www.classifyre.com/pl/alternatywa-dla-microsoft-purview/): Microsoft Purview Data Governance (Unified Catalog i Data Map) zostaje wycofany 12 listopada 2027 (M365 Security/Compliance bez zmian) – ścieżka wyjścia bez Fabric, w 100% Apache-2.0, dla SQL Server, Entra ID i Power BI
- [Strona główna](https://www.classifyre.com/pl/): Przegląd suwerennego data governance od wykrywania po egzekwowanie
- [Zarządzanie dostępem do danych](https://www.classifyre.com/pl/zarzadzanie-dostepem-do-danych/): Jak działają grupy katalogowe, filtry wierszy, maskowanie i logi audytowe
- [Automatyzacja data governance](https://www.classifyre.com/pl/automatyzacja-data-governance/): Kontrolowani zautomatyzowani agenci do rutynowego dostępu z maskowaniem, triage’u propozycji produktów danych i monitorowania jakości
- [Wersja pokazowa na żywo i akta spraw](https://www.classifyre.com/pl/blog/cases/): Interaktywne centrum 12 działających, dostępnych tylko do odczytu obszarów roboczych
- [Maskowanie danych Salesforce](https://www.classifyre.com/pl/maskowanie-danych-salesforce/): Obiekty Salesforce na żywo w SQL i BI z maskowaniem danych osobowych, regułami wierszy, firmowymi detektorami, konfiguracją tylko do odczytu i ograniczeniami
- [Kontrola dostępu do danych CRM](https://www.classifyre.com/pl/kontrola-dostepu-do-danych-crm/): Co Classifyre odczytuje w Salesforce, HubSpot, Dynamics 365 i Attio oraz jak działają reguły dostępu
- [DataHub vs OpenMetadata vs Classifyre](https://www.classifyre.com/pl/porownanie-datahub-openmetadata/): Porównanie trzech podejść przypięte do konkretnych commitów (licencje, koszt profilowania, wykrywanie danych osobowych, maskowany SQL/BI/MCP na żywo i uczciwe granice)
- [Delta Sharing vs Classifyre – albo oba](https://www.classifyre.com/pl/alternatywa-dla-delta-sharing/): Udostępnianie plików Parquet kontra kontrolowane udostępnianie SQL bez kopiowania z automatycznym maskowaniem danych osobowych i filtrami wierszy fail-closed, przetestowane na żywo; od v0.9.23 Classifyre odczytuje też Delta Shares jako źródło (skan danych osobowych, maskowanie, lineage)
- [Classifyre vs Immuta](https://www.classifyre.com/pl/alternatywa-dla-immuta/): Wyważone porównanie architektury, tabela ocen, mocne strony i uczciwe ograniczenia
- [Classifyre vs Unity Catalog](https://www.classifyre.com/pl/alternatywa-dla-unity-catalog/): Porównanie rozwiązania natywnego dla Databricks z wielosystemowym open source
- [Obsługiwane źródła](https://www.classifyre.com/pl/sources/): Wszystkie konektory pogrupowane według typu, każdy z linkiem do konfiguracji
- [Informacje o wydaniach](https://www.classifyre.com/pl/release-notes/): Wszystkie zmiany każdego wydania prosto z changeloga w repozytorium
- [Wdrożenie i self-hosting](https://www.classifyre.com/pl/get/): Obraz Dockera do testów oraz chart Helm dla Kubernetes i OpenShift
- [Bezpieczeństwo](https://www.classifyre.com/pl/security/): Model bezpieczeństwa self-hosted Apache-2.0, przechowywane dane (wykrycia ze skanów i wyniki zapytań przez 24 h w twojej infrastrukturze), okna offboardingu (<=30 dni samo katalogowanie; <1 min serwer tożsamości), log odczytów SQL, SECURITY.md i wyraźne granice (brak SOC 2 / ISO 27001)
- [Pomoc i kontakt](https://www.classifyre.com/pl/support/): Materiały samoobsługowe, zgłoszenia na GitHubie i bezpośrednie pytania techniczne
- [O Classifyre](https://www.classifyre.com/pl/made-in-europe/): Tworzone w Austrii według europejskich standardów prywatności i bezpieczeństwa, wdrażane na całym świecie
- [Reagowanie na incydenty](https://www.classifyre.com/pl/use-cases/incident-response/): Śledzenie wycieków danych, wielosystemowe odciski danych i sprawy

## Dokumentacja i kod

- [Dokumentacja produktów danych](https://docs.classifyre.com/data-products/) (po angielsku)
- [Indeks dokumentacji dla asystentów AI](https://docs.classifyre.com/llms.txt) (po angielsku)
- [Dokumentacja](https://docs.classifyre.com/) (po angielsku)
- [Kod źródłowy (GitHub, Apache-2.0)](https://github.com/classifyre/classifyre)
- [Wersja pokazowa na żywo](https://showcase.classifyre.com/pl/)
