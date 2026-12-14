"""7 · DSGVO & Betriebsrat-Safe BI: HR data in PostgreSQL, the spreadsheets people
made of it, and an IT service desk where names end up in free text.

The staff list is on the shared drive four times: once where HR keeps it, and
three copies. One person's data (Auskunftsersuchen) is in all three systems.
"""

from __future__ import annotations

import datetime as dt
import random

import documents
from common import People, Row, ascii_name, day, iban, month, phone, steuer_id, svnr

SITES = {"Wien": "AT", "Graz": "AT", "München": "DE", "Stuttgart": "DE"}
DEPARTMENTS = {"Produktion": ("4100", 34, 48), "Logistik": ("4200", 31, 42), "Vertrieb": ("5100", 42, 78),
               "Kundendienst": ("5200", 33, 47), "IT": ("6100", 48, 88), "Verwaltung": ("6200", 36, 60)}
#: The employee whose data the Art. 15 request is about.
SUBJECT = "PNR-104217"
TICKETS = (
    ("Passwort zurücksetzen", "{name} ({pnr}) kommt nach dem Urlaub nicht mehr in das System. Rückruf unter {phone}."),
    ("Neuer Laptop", "Bitte Gerät für {name} vorbereiten, Abteilung {dept}. Abholung am Standort {site}."),
    ("Zugriff auf Laufwerk", "{name} braucht Zugriff auf den Ordner Controlling. Freigabe liegt per E-Mail vor: {mail}."),
    ("Drucker ohne Funktion", "Der Drucker im zweiten Stock zieht kein Papier ein. Standort {site}."),
    ("VPN bricht ab", "Die Verbindung von {mail} bricht seit Montag alle zehn Minuten ab."),
    ("Krankmeldung falsch gebucht", "{name} ({pnr}) war nur zwei Tage krank, im System stehen fünf."),
)


def build() -> dict:
    rng, people = random.Random(707), People(707)
    employees: list[Row] = []
    for n in range(180):
        first, last = people.next("AT")
        site = rng.choice(list(SITES))
        department = rng.choice(list(DEPARTMENTS))
        _, low, high = DEPARTMENTS[department]
        born = dt.date(rng.randint(1963, 2003), rng.randint(1, 12), rng.randint(1, 28))
        hired = day(rng.randint(40, 5200))
        left = day(rng.randint(0, 330)) if rng.random() < 0.11 else None
        employees.append({
            "personalnummer": f"PNR-{104210 + n}", "vorname": first, "nachname": last,
            "email": f"{ascii_name(first)}.{ascii_name(last)}@example.com", "telefon": phone(rng, "DE"),
            "svnr": svnr(rng, born) if SITES[site] == "AT" else None,
            "steuer_id": steuer_id(rng) if SITES[site] == "DE" else None,
            "iban": iban(rng, SITES[site]), "gehalt_brutto": rng.randint(low, high) * 1000,
            "standort": site, "abteilung": department, "eintritt": hired,
            "austritt": left if left and left > hired else None,
            "bewertung": rng.choice(["übertrifft die Erwartungen", "erfüllt die Erwartungen", "erfüllt die Erwartungen",
                                     "Entwicklungsbedarf"]),
        })
    absences = [{"personalnummer": e["personalnummer"], "monat": month(back),
                 "krankheitstage": rng.choice([0, 0, 0, 0, 1, 2, 3, 6]), "urlaubstage": rng.choice([0, 1, 2, 5, 10])}
                for e in employees for back in (3, 2, 1)]
    headcount = [{"abteilung": d, "standort": s, "monat": month(back),
                  "koepfe": sum(e["abteilung"] == d and e["standort"] == s and e["eintritt"] <= month(back)
                                and not (e["austritt"] and e["austritt"] < month(back)) for e in employees)}
                 for d in DEPARTMENTS for s in SITES for back in range(5, -1, -1)]
    cost_centers = [{"kostenstelle": cc, "abteilung": d, "budget_eur": float(rng.randrange(9, 30) * 100000)}
                    for d, (cc, _, _) in DEPARTMENTS.items()]
    tickets = []
    for n in range(90):
        e = employees[7] if n in (11, 48) else rng.choice(employees)
        subject, body = TICKETS[0] if n == 11 else TICKETS[5] if n == 48 else rng.choice(TICKETS)
        tickets.append({"ticket_nr": f"IT-{3001 + n}", "erstellt": day(rng.randint(0, 80)), "betreff": subject,
                        "beschreibung": body.format(name=f"{e['vorname']} {e['nachname']}", pnr=e["personalnummer"],
                                                    phone=e["telefon"], dept=e["abteilung"], site=e["standort"],
                                                    mail=e["email"]),
                        "status": rng.choice(["offen", "erledigt", "erledigt"])})
    assert employees[7]["personalnummer"] == SUBJECT

    staff = [{"Personalnummer": e["personalnummer"], "Vorname": e["vorname"], "Nachname": e["nachname"],
              "E-Mail": e["email"], "SVNR": e["svnr"] or "", "IBAN": e["iban"], "Abteilung": e["abteilung"],
              "Standort": e["standort"]} for e in employees[:80]]
    raises = [{"Personalnummer": e["personalnummer"], "Name": f"{e['vorname']} {e['nachname']}",
               "Gehalt alt": e["gehalt_brutto"], "Gehalt neu": round(e["gehalt_brutto"] * rng.uniform(1.02, 1.07), -2)}
              for e in employees[:45]]
    leavers = [{"Abteilung": d, "Köpfe": sum(e["abteilung"] == d for e in employees),
                "Austritte 2026": sum(e["abteilung"] == d and bool(e["austritt"]) for e in employees)} for d in DEPARTMENTS]
    original = documents.xlsx({"Mitarbeiter": staff})
    return {
        "postgres": {"hr_core": {
            "hr": {
                "employees": ("personalnummer text PRIMARY KEY, vorname text, nachname text, email text, telefon text, "
                              "svnr text, steuer_id text, iban text, gehalt_brutto integer, standort text, "
                              "abteilung text, eintritt date, austritt date, bewertung text", employees),
                "department_headcount": ("abteilung text, standort text, monat date, koepfe integer, "
                                         "PRIMARY KEY (abteilung, standort, monat)", headcount),
                "payroll_cost_centers": ("kostenstelle text PRIMARY KEY, abteilung text UNIQUE, "
                                         "budget_eur numeric(12,2)", cost_centers),
                "shift_absences": ("personalnummer text REFERENCES hr.employees, monat date, krankheitstage integer, "
                                   "urlaubstage integer, PRIMARY KEY (personalnummer, monat)", absences),
            },
        }, "service_desk": {"it": {"tickets": ("ticket_nr text PRIMARY KEY, erstellt date, betreff text, "
                                               "beschreibung text, status text", tickets)}}},
        "files": {"hr-shared-drive": {
            "Personal/Mitarbeiterliste_2026_final.xlsx": original,
            "Controlling/Kopien/Mitarbeiterliste_2026_final.xlsx": original,
            "Vertrieb/Ablage/Mitarbeiterliste_2026_final (2).xlsx": original,
            "Controlling/Export/Mitarbeiterliste_2026.csv": documents.table(staff, ";"),
            "Controlling/Gehaltsrunde_Q3_Kopie.csv": documents.table(raises, ";"),
            "Controlling/Fluktuation_Abteilung.xlsx": documents.xlsx({"Fluktuation": leavers}),
            "Betriebsrat/Betriebsvereinbarung_BI_Entwurf.docx": documents.docx(
                "Betriebsvereinbarung über Auswertungen mit Personaldaten (Entwurf)", [
                    "1. Gegenstand", "Diese Vereinbarung regelt, welche Personaldaten für Auswertungen verwendet werden.",
                    "2. Keine Leistungs- und Verhaltenskontrolle",
                    "Auswertungen über einzelne Beschäftigte sind ausgeschlossen. Berichte zeigen Abteilungen, keine "
                    "Personen. Gruppen mit weniger als fünf Personen werden nicht ausgewiesen.",
                    "3. Technische Umsetzung",
                    "Personalnummer und E-Mail werden als Hash ausgegeben. Gehalt, Krankheitstage und Bewertung sind "
                    "gesperrt.", "4. Nachweis", "Der Betriebsrat kann die Regeln und die freigegebene Abfrage einsehen."]),
        }},
    }
