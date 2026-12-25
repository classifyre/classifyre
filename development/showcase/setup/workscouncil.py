"""7 · DSGVO & Betriebsrat-Safe BI: HR reports by department that cannot single
anybody out, and where a person's data lies when they ask.
"""

from __future__ import annotations

from sc import HASH, INTERNAL, LAST_FOUR, PERSONAL, SCRUB, Workspace, postgres, s3, steps

ws = Workspace(
    "dach-betriebsrat-dsgvo-bi", "HR Data Governance (DSGVO)",
    "HR reports made for DSGVO and works council rules: salaries locked, employee numbers hashed, Excel lists with staff data found.",
    ["DACH & EU Compliance"],
    [("Case study: Works-council-ready Power BI reports", "https://www.classifyre.com/blog/cases/dach-betriebsrat-dsgvo-bi/"),
     ("Leitfaden: Berechtigungskonzept technisch umsetzen (DE)", "https://www.classifyre.com/de/berechtigungskonzept-umsetzen"),
     ("Made in Europe & Self-Hosted Security", "https://www.classifyre.com/de/made-in-europe"),
     ("Talk about your own sources", "https://www.classifyre.com/support")])

HR, DESK = "hr_core.hr", "service_desk.it"
SUBJECT = "PNR-104217"
LOCKED = {"classification": "sensitive", "access": "restrict"}
DETECTORS = [{
    "key": "personalnummer", "name": "Personalnummer",
    "description": "Die Personalnummer (PNR-XXXXXX). Sie macht aus einer Auswertung eine Auswertung über eine Person.",
    "pipelineSchema": {"type": "REGEX", "patterns": {"personalnummer": {
        "pattern": r"\bPNR-[0-9]{6}\b", "description": "PNR und sechs Ziffern", "severity": "high"}}}}]


def create() -> None:
    ws.create()


def publish() -> None:
    ws.publish()


def sources() -> None:
    ids = ws.detectors(DETECTORS, {"personalnummer": "sensitive"})
    own = [ids["personalnummer"]]
    ws.sources([postgres("HR core", "hr_core", custom_detectors=own), s3("HR shared drive", "hr-shared-drive", custom_detectors=own),
                postgres("Service desk", "service_desk", custom_detectors=own)])


def govern() -> None:
    ws.grants([(g, "viewer") for g in ("/people-and-culture", "/works-council")])
    ws.grants([("/finance", "data-consumer"), ("/bi-analysts", "data-consumer"), ("/people-and-culture", "dataset-publisher")])
    ws.roles([(s, role, who) for s in ("hr_core", "hr_shared_drive", "service_desk")
              for role, who in (("OWNER", "lena.brunner" if s != "service_desk" else "jakob.lindner"),
                                ("STEWARD", "/privacy-office"), ("CUSTODIAN", "/data-platform"))])
    ws.describe({
        f"{HR}.employees": {"description": "Personalstamm. Gehalt, Bewertung und Sozialversicherungsnummer sind gesperrt: auch wer "
                                           "Klartextrechte hat, sieht sie nicht.", "legalBasis": "CONTRACT",
                            "retention": "Sieben Jahre nach Austritt"},
        f"{HR}.shift_absences": {"description": "Krankheits- und Urlaubstage je Monat. Krankheitstage sind Gesundheitsdaten "
                                                "(Art. 9 DSGVO) und gesperrt.", "legalBasis": "LEGAL_OBLIGATION"},
        f"{HR}.department_headcount": {"description": "Köpfe je Abteilung, Standort und Monat. Ohne Bezug zu Personen."},
        f"{DESK}.tickets": {"description": "IT-Tickets. Im Freitext stehen Namen, E-Mails und Personalnummern.",
                            "legalBasis": "LEGITIMATE_INTERESTS"}})
    ws.columns({
        f"{HR}.employees": {
            "personalnummer": {**HASH, "classification": "sensitive"}, "vorname": PERSONAL, "nachname": PERSONAL, "email": HASH,
            "telefon": LAST_FOUR, "svnr": LOCKED, "steuer_id": LOCKED, "iban": LAST_FOUR, "gehalt_brutto": LOCKED,
            "bewertung": LOCKED, "abteilung": INTERNAL, "standort": INTERNAL},
        f"{HR}.shift_absences": {"personalnummer": {**HASH, "classification": "sensitive"}, "krankheitstage": LOCKED},
        f"{DESK}.tickets": {"beschreibung": {**SCRUB, "maskKind": "redact"}}})
    ws.grants([("/people-and-culture", "data-reader", "source", "hr_core"), ("/privacy-office", "data-reader", "source", "hr_core"),
               ("/privacy-office", "data-reader", "source", "service_desk"),
               ("/finance/group-controlling", "data-reader", "asset", f"{HR}.department_headcount"),
               ("/works-council", "data-reader", "asset", f"{HR}.department_headcount")])
    ws.certify(f"{HR}.employees", f"{HR}.shift_absences", f"{HR}.payroll_cost_centers", f"{HR}.department_headcount")


# Heads are counted as rows, not as distinct employee numbers: a number made from a hashed column would be a hash too.
KPIS = f"""
WITH koepfe AS (
  SELECT abteilung, standort, count(*) AS beschaeftigte, count(austritt) AS austritte
  FROM {HR}.employees
  GROUP BY 1, 2
  HAVING count(*) >= 5
),
urlaub AS (
  SELECT e.abteilung, e.standort, round(avg(a.urlaubstage), 1) AS urlaubstage_je_monat
  FROM {HR}.employees e
  JOIN {HR}.shift_absences a ON a.personalnummer = e.personalnummer
  GROUP BY 1, 2
)
SELECT
  k.abteilung,
  k.standort,
  k.beschaeftigte,
  k.austritte,
  round(100.0 * k.austritte / k.beschaeftigte, 1) AS fluktuation_prozent,
  u.urlaubstage_je_monat,
  c.budget_eur AS budget_abteilung_eur
FROM koepfe k
JOIN {HR}.payroll_cost_centers c ON c.abteilung = k.abteilung
LEFT JOIN urlaub u ON u.abteilung = k.abteilung AND u.standort = k.standort
"""


def products() -> None:
    kpis = ws.dataset(
        "lena.brunner", "betriebsrat_approved_department_kpis", "people",
        "Beschäftigte, Austritte, Fluktuation und Urlaub je Abteilung und Standort. Gruppen unter fünf Personen fehlen. "
        "Keine Personalnummer, kein Gehalt, keine Krankheitstage: die Sperren der Tabellen gelten auch hier, für alle.",
        KPIS, "/people-and-culture", [("/finance", "data-reader"), ("/bi-analysts", "data-reader"), ("/works-council", "data-reader")])
    ws.quality(kpis, [
        {"name": "Keine Gruppe unter fünf Personen", "dimension": "conformity", "type": "sql", "metric": "query",
         "arguments": {"query": "SELECT count(*) FROM {object} WHERE beschaeftigte < 5"}, "operator": "mustBe", "threshold": 0,
         "schedule": "daily", "severity": "CRITICAL",
         "businessImpact": "Kleine Gruppen machen einzelne Beschäftigte erkennbar. So steht es in der Betriebsvereinbarung."},
        {"name": "Fluktuation zwischen 0 und 100", "dimension": "accuracy", "type": "sql", "metric": "query",
         "arguments": {"query": "SELECT count(*) FROM {object} WHERE fluktuation_prozent NOT BETWEEN 0 AND 100"},
         "operator": "mustBe", "threshold": 0, "schedule": "daily", "severity": "MEDIUM"}])
    request, new = ws.request(
        "ana.petrovic", "Fluktuation je Abteilung für das Controlling",
        "Das Controlling möchte die Fluktuation je Abteilung in Power BI sehen. Der Betriebsrat stimmt zu, wenn keine Auswertung "
        "über einzelne Personen möglich ist und Gruppen unter fünf Personen fehlen.",
        "/data-platform", "/finance",
        ws.canvas({"e": (f"{HR}.employees", ["abteilung", "standort", "eintritt", "austritt"], 0, 0),
                   "a": (f"{HR}.shift_absences", ["monat", "urlaubstage"], 1, 0),
                   "k": (f"{HR}.payroll_cost_centers", ["kostenstelle", "budget_eur"], 0, 1),
                   "h": (f"{HR}.department_headcount", ["monat", "koepfe"], 1, 1)},
                  [("e.personalnummer", "a.personalnummer", "LEFT"), ("e.abteilung", "k.abteilung", "INNER"),
                   ("e.abteilung", "h.abteilung", "LEFT")]))
    if new:
        ws.deliver("jakob.lindner", request, kpis, "Geliefert wie mit dem Betriebsrat besprochen: nur Abteilungen, keine Personen, "
                   "Gruppen ab fünf.")


def meaning() -> None:
    ws.glossary("Begriffe für HR-Auswertungen", {
        "Betriebsvereinbarung": "Vereinbarung zwischen Arbeitgeber und Betriebsrat. Was dort über Auswertungen steht, ist hier als "
                                "Maske, Sperre oder Regel eingestellt und kann eingesehen werden.",
        "Leistungs- und Verhaltenskontrolle": "Auswertungen, aus denen sich Leistung oder Verhalten einzelner Beschäftigter "
                                              "ablesen lässt. Mitbestimmungspflichtig (§ 87 BetrVG, §§ 96, 96a ArbVG).",
        "Datenminimierung": "Nur die Daten verwenden, die der Zweck braucht (Art. 5 DSGVO). Für Fluktuation reicht die Abteilung.",
        "Auskunftsrecht": "Wer fragt, erfährt innerhalb eines Monats, welche Daten über ihn verarbeitet werden (Art. 15 DSGVO).",
        "Feste Untergrenze": "Ein Datensatz zeigt eine Spalte höchstens so offen wie die Tabelle, aus der sie kommt. Das kann "
                             "niemand im Datensatz lockern.",
        "Excel-Schatten-IT": "Listen aus dem Personalsystem, die jemand exportiert und kopiert hat und die keiner löscht.",
        "Fluktuation": "Austritte im Jahr geteilt durch die Beschäftigten der Abteilung, in Prozent.",
    })


def cases() -> None:
    found, files = ws.all_findings(), ws.files()

    def asset(part: str) -> str:
        return next(i for n, i in files.items() if part in n)

    kpis = next(
        d for d in ws._items(ws.admin.get("shared-datasets")) if d["name"] == "betriebsrat_approved_department_kpis")
    ws.case(
        ws.steward, "Betriebsvereinbarung: technischer Nachweis für Power BI", "MEDIUM", "IN_PROGRESS",
        "Der Betriebsrat will nicht nur lesen, was vereinbart ist, sondern sehen, dass es eingestellt ist. Deshalb steht hier jeder Punkt der Vereinbarung neben der Einstellung, die ihn umsetzt.\n\n"
        "| Vereinbart | Eingestellt |\n| --- | --- |\n"
        "| Keine Auswertung über Personen | Personalnummer und E-Mail nur als Hash |\n"
        "| Gehalt, Bewertung, Krankheitstage bleiben bei HR | gesperrt, auch mit Klartextrecht |\n"
        "| Keine Gruppe unter fünf Personen | im Datensatz gefiltert und wöchentlich geprüft |\n\n"
        "Direkte Datenbankzugänge und Ordnerrechte sind nicht Teil dieses Nachweises. Sie werden getrennt entzogen.",
        [],
        [(ws.asset(f"{HR}.employees"), "Gehalt, Bewertung, SVNR und Steuer-ID gesperrt, Personalnummer als Hash."),
         (ws.asset(f"{HR}.shift_absences"), "Krankheitstage gesperrt."),
         (str(kpis.get("assetId") or kpis["id"]), "Der freigegebene Datensatz mit zwei wöchentlichen Prüfungen."),
         (asset("Betriebsvereinbarung_BI_Entwurf"), "Der Entwurf, Punkt 2 und 3.")],
        [("2026-11-18", "Erstes Gespräch mit dem Betriebsrat", "Offene Frage: kann jemand die Maske im Bericht ausschalten?"),
         ("2026-12-01", "Sperren und Hash eingestellt", "Datenschutz und Personalabteilung gemeinsam."),
         ("2026-12-08", "Datensatz freigegeben", "Der Betriebsrat sieht die Abfrage und die Regeln.")],
        [("SUPPORTED", "Aus dem Datensatz lässt sich keine Person ablesen",
          "Es gibt nur Abteilungen mit mindestens fünf Personen, und keine Spalte mit Bezug zu einer Person."),
         ("SUPPORTED", "Niemand kann die Maske im Datensatz aufheben", "Die Regeln der Tabellen gelten als Untergrenze."),
         ("PROPOSED", "Die Vereinbarung reicht auch für Schichtpläne", "Noch nicht geprüft.")])
    person = [f for f in found if SUBJECT in str(f.get("matchedContent"))]
    person_assets = {f["assetId"] for f in person}
    ws.case(
        ws.steward, "Auskunftsersuchen nach Art. 15 DSGVO: PNR-104217", "HIGH", "IN_PROGRESS",
        "Eine beschäftigte Person möchte wissen, welche Daten über sie gespeichert sind. Frist: 2. Jänner 2027.\n\n"
        "Die Personalnummer wurde in der Datenbank, in Tickets und in Dateien gefunden. Die Kopien der Mitarbeiterliste gehören "
        "gelöscht, stehen aber in der Auskunft.",
        person,
        [(i, "Enthält die Mitarbeiterliste mit dieser Person.") for n, i in files.items()
         if "Mitarbeiterliste" in n and i not in person_assets]
        + ([] if ws.asset(f"{HR}.employees") in person_assets else [(ws.asset(f"{HR}.employees"), "Stammdaten.")]),
        [("2026-12-02", "Ersuchen eingegangen", "Per E-Mail an den Datenschutz."),
         ("2026-12-04", "Alle Fundstellen gesammelt", "Datenbank, Service Desk und gemeinsames Laufwerk.")],
        [("SUPPORTED", "Es gibt Kopien außerhalb des Personalsystems", "Vier Dateien auf dem gemeinsamen Laufwerk.")])


def activity() -> None:
    lena, ana, markus, thomas = (ws.as_(p) for p in ("lena.brunner", "ana.petrovic", "markus.ebner", "thomas.gruber"))
    kpis = "shared.people.betriebsrat_approved_department_kpis"
    print(markus.query(f"SELECT abteilung, sum(beschaeftigte) AS beschaeftigte, sum(austritte) AS austritte FROM {kpis} GROUP BY 1 ORDER BY 2 DESC"))
    print(thomas.query(f"SELECT min(beschaeftigte) AS kleinste_gruppe FROM {kpis}"))
    print(ana.query(f"SELECT standort, sum(austritte) AS austritte FROM {kpis} GROUP BY 1"))
    print("HR owner:", lena.query(f"SELECT personalnummer, gehalt_brutto FROM {HR}.employees LIMIT 1"))
    blocked = ana.run(f"SELECT personalnummer, gehalt_brutto FROM {HR}.employees LIMIT 1")
    print("analyst on salaries:", blocked.get("status"), str(blocked.get("error"))[:120])


if __name__ == "__main__":
    steps(globals(), ["create", "sources", "govern", "products", "meaning", "cases", "activity"])
