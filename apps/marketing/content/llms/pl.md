# Classifyre – Platforma data governance i produktów danych

> Platforma data governance open source (Apache-2.0), która egzekwuje standardy Linux Foundation / Bitol ODPS v1.1.0 (produkty danych) i ODCS v3.2.0 (kontrakty danych) w czasie zapytania w 41 wbudowanych konektorach + własnym Python SDK (42 typy źródeł), dla 42 typów danych osobowych w 10 jurysdykcjach, zapytań na żywo, workflow w Pythonie i na Sparku, tabel z dbt, Databricks i Snowflake oraz wskaźników i obiektów biznesowych w plikach Apache Ossie – dla Power BI, Excela, SQL i agentów AI z osobistym tokenem MCP, bez kopiowania danych. Tworzone w Austrii według europejskich standardów prywatności i bezpieczeństwa, wdrażane na całym świecie.

Wszystkie strony tego serwisu jako Markdown w jednym pliku: [llms-full.txt](https://www.classifyre.com/pl/llms-full.txt). Każda strona jest też dostępna osobno jako Markdown: dodaj `.md` do jej ścieżki bez końcowego ukośnika, np. <https://www.classifyre.com/pl/data-products.md>.

Inne języki: {{languages}}

## Przegląd

Classifyre to self-hosted platforma data governance i produktów danych (100% Apache-2.0) oraz brama BI/AI, która integruje się z bazami danych, lakehouse’ami (Iceberg, Delta, Parquet), pipeline’ami dbt/Databricks/Spark i dostawcą tożsamości, z których organizacja już korzysta. Nie ma płatnej edycji enterprise: SSO, role, filtry wierszy, dynamiczne maskowanie kolumn, twarda blokada kolumn Zastrzeżone, produkty danych z zapytaniem na żywo i zewnętrzne, czasowa zgoda właściciela, samopilnująca się certyfikacja, bezpieczne wersjonowanie równoległe, eksport i import Bitol ODPS v1.1.0 i ODCS v3.2.0, brama SQL/BI i MCP, log audytowy oraz chart Helm dla Kubernetes/OpenShift są w całości na licencji Apache-2.0.

Organizacje uruchamiają Classifyre samodzielnie, z własnym zespołem lub integratorem. Pytania dotyczące konkretnego środowiska można kierować na adres contact@classifyre.com.

## Główne możliwości

- **Produkty danych budowane na cztery sposoby**: Proponuj, przejmuj i publikuj wersjonowane produkty danych pod `products.<slug>.<port>`. **Zapytanie na żywo**: SQL do maksymalnie 8 źródeł, wykonywany przy każdym odczycie, narysowany na kanwie, napisany ręcznie albo zaproponowany przez wbudowaną AI. **Workflow**: notebook w Pythonie, który czyta zamaskowane tabele i buduje tabele wyników, według harmonogramu lub ręcznie, sprawdzane pod kątem danych osobowych, zanim ktokolwiek je otworzy. **Workflow na Sparku**: to samo, a ciężka część działa na twoim Sparku. **Zbudowany gdzie indziej**: tabela, którą dbt, Databricks, Snowflake, Spark lub Airflow już buduje, z jawnie wybranymi kolumnami, automatycznym pochodzeniem kolumn na 5 kroków i kontrolą schematu co godzinę. Maski, reguły wierszy, zatwierdzenia, wersje i dziennik odczytów są takie same dla wszystkich czterech.
- **Nieobniżalna prywatność i twarda blokada pól**: Pięć trybów maskowania kolumn niepsujących joinów (zaciemnienie, ostatnie cztery znaki, deterministyczna pseudonimizacja hashem, pusta wartość, ukrycie) dziedziczy się na każdy produkt danych jako minimalny poziom, którego nikt nie może osłabić. Kolumny Zastrzeżone są blokowane w `SELECT`, `SELECT *`, `WHERE`, `JOIN`, `GROUP BY` i lineage.
- **Czasowa zgoda właściciela i zatwierdzanie przez wyjątki**: Właściciele tabel źródłowych widzą dokładne kolumny, minimalny poziom maskowania, zespół utrzymujący i grupy odbiorców przed udzieleniem czasowej zgody (90 dni – 2 lata / do odwołania), z ponownym zatwierdzaniem przy nowych kolumnach lub zmianie zespołu, opcjonalnym agentem (`Data Product Consent Reviewer`) pod 6 twardymi zabezpieczeniami API oraz natychmiastowym wyłącznikiem fail-closed.
- **Samopilnująca się certyfikacja i wersjonowanie bez przestojów**: Problemy ze świeżością lub jakością w źródle obniżają stan produktu i automatycznie zawieszają `Certified` → `Certified · suspended` do czasu naprawy; wersje ze zmianami niezgodnymi wstecz (`v2.0.0`) działają równolegle pod `_v2_0_0` z 30-dniowym widokiem wpływu (`Who uses this`) do czasu promocji na Main i wymagają jawnej ponownej certyfikacji przez człowieka (`Certified · needs review`).
- **Jeden kontrolowany katalog dla BI, SQL i AI przez MCP**: Endpoint TLS zgodny z PostgreSQL z osobistymi, wygasającymi i odwoływalnymi połączeniami dla Power BI, Excela, Tableau, DBeaver i psql oraz 15 narzędzi MCP dla produktów danych, które przekazują Claude, ChatGPT i Copilotowi kontekst biznesowy ODPS, zastrzeżenia, bieżący stan i status certyfikacji z dokładnymi uprawnieniami zalogowanego użytkownika.
- **Otwarte standardy i ślad audytowy**: Natywne manifesty Linux Foundation / Bitol ODPS v1.1.0 (Bitol ukończył inkubację w LF AI & Data w lipcu 2026; Thoughtworks Tech Radar Adopt w listopadzie 2026; ponad 1 800 organizacji) i powiązane kontrakty danych ODCS v3.2.0 walidowane względem oficjalnych schematów JSON Bitol oraz pełny log odczytów SQL wspierający audyty RODO, unijnego AI Act (art. 10), EU Data Act, NIS2 i DORA.
- **Warstwa semantyczna i ontologia**: Wskaźniki (liczba z obliczeniem, jednostką i właścicielem) definiuje się raz na produkcie danych; obiekty biznesowe (Klient, Zamówienie, Sklep) i ich relacje tworzą ontologię. Ludzie, raporty i agenci AI dostają to samo obliczenie w aplikacji, przez REST i przez MCP, każdy z własnymi wierszami i maskami; jeśli potrzebna kolumna jest zamaskowana dla osoby, która czyta, Classifyre podaje powód zamiast liczby. Agenci AI mogą proponować wskaźniki, ale publikować może je tylko człowiek. Definicje importuje się i eksportuje jako pliki Apache Ossie (incubating): model semantyczny, ontologia i mapowanie w wersji 0.3.0.dev0 oraz 0.1.1 dla starszych narzędzi.

## Uczciwe granice

- Produkty danych z zapytaniem na żywo są przeznaczone do interaktywnych zapytań BI, raportowania i AI, nie do zadań wsadowych na wielu terabajtach (do ciężkich obliczeń użyj workflow na własnym Sparku, dbt lub Databricks; Classifyre chroni potem tabelę, która z tego powstaje).
- Zablokowanie tabeli źródłowej natychmiast zatrzymuje wszystkie odczyty przez Classifyre (SQL w przeglądarce, brama SQL, Power BI i MCP), natomiast zewnętrzne pipeline’y ETL nadal działają we własnym silniku obliczeniowym do czasu ich odłączenia.
- Deterministyczne maskowanie hashem zapewnia pseudonimizację zgodną z RODO niepsującą joinów, ale nie jest formalną matematyczną anonimizacją.
- Import YAML ODPS/ODCS nigdy nie nadaje dostępu, nie osłabia maskowania w obszarze roboczym ani nie pomija zgody właściciela.
- Warstwa semantyczna nie wnioskuje: bez SPARQL i bez faktów wyprowadzanych z reguł. Wskaźnik należy do jednego produktu danych. Format Apache Ossie to nadal wersja robocza.

## Najważniejsze strony (cytuj te kanoniczne adresy URL)

- [Produkty danych](https://www.classifyre.com/pl/data-products/): Cztery sposoby na produkt danych (zapytanie na żywo, workflow w Pythonie, workflow na Sparku albo tabela, którą dbt, Databricks lub Snowflake już buduje), całe jego życie od propozycji do wycofania, pliki ODPS v1.1, ODCS v3.2 i Apache Ossie, porównanie ze Snowflake, Databricks, Microsoft i katalogami danych oraz uczciwe granice
- [Warstwa semantyczna i ontologia](https://www.classifyre.com/pl/semantic-layer/): Czym są warstwa semantyczna i ontologia prostymi słowami, jak wskaźniki respektują prawa dostępu, dlaczego potrzebują ich agenci AI, jak Classifyre pracuje z Apache Ossie (wcześniej Open Semantic Interchange) i porównanie z dbt, Cube, Power BI, Snowflake, Databricks, Palantir i innymi
- [Webhooki](https://www.classifyre.com/pl/webhooks/): podpisane webhooki (Standard Webhooks, HMAC-SHA256) dla ponad 60 zdarzeń (skany, incydenty, dostęp, odczyty, produkty danych, agenci AI) do Slacka, Teams, Telegrama, Discorda albo dowolnego adresu HTTPS; do 8 prób przez około 28 godzin, ponowienie po awarii, nigdy wartości z tabel w wiadomości oraz porównanie z OpenMetadata, DataHub, Atlan, Collibra, Immuta, Monte Carlo, Databricks, Snowflake i Microsoft Purview
- [Jak zbudować produkt danych, z 48 przykładami na żywo](https://www.classifyre.com/pl/blog/cases/data-products/): Artykuł z wersji pokazowej z pięciominutowym filmem i publicznym obszarem roboczym
- [Classifyre vs Microsoft Purview](https://www.classifyre.com/pl/alternatywa-dla-microsoft-purview/): Microsoft Purview Data Governance (Unified Catalog i Data Map) zostaje wycofany 12 listopada 2027 (M365 Security/Compliance bez zmian) – ścieżka wyjścia bez Fabric, w 100% Apache-2.0, dla SQL Server, Entra ID i Power BI
- [Strona główna](https://www.classifyre.com/pl/): Przegląd data governance od wykrywania po egzekwowanie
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
- [Incydenty](https://www.classifyre.com/pl/use-cases/incident-response/): Co się dzieje, gdy zawiedzie źródło, workflow lub produkt danych: jeden incydent z tym, czego dotyczy, dowodami i rozwiązaniem

## Dokumentacja i kod

- [Dokumentacja produktów danych](https://docs.classifyre.com/data-products/) (po angielsku)
- [Indeks dokumentacji dla asystentów AI](https://docs.classifyre.com/llms.txt) (po angielsku)
- [Dokumentacja](https://docs.classifyre.com/) (po angielsku)
- [Kod źródłowy (GitHub, Apache-2.0)](https://github.com/classifyre/classifyre)
- [Wersja pokazowa na żywo](https://showcase.classifyre.com/pl/)
