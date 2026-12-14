"""What every showcase data set shares: people, identifiers and dates.

Everything is generated the same way on every run, and nothing can belong to
anyone:

* e-mails are under example.com (reserved);
* phone numbers are the ranges regulators keep for film and TV: 020 7946 0xxx
  (UK), 030 23125 xxx, 089 99998 xxx and 0171 39200 xx (Germany);
* IBANs have a correct check sum, so they are recognised, but a bank code no
  bank has: German codes never start with 9, Austrian ones are never 000xx, and
  no UK bank is called XXXX;
* social insurance numbers have the right shape and a wrong check digit;
* card numbers are the card networks' published test numbers;
* keys and tokens were made up. They are put together from pieces, so this
  public repository holds no string a secret scanner would stop at.
"""

from __future__ import annotations

import datetime as dt
import random
import unicodedata
from typing import Any

Row = dict[str, Any]

TODAY = dt.date(2026, 12, 11)

FIRST_DE = ("Anna Lukas Katharina Maximilian Julia Florian Sophie Tobias Magdalena Sebastian Elisabeth "
            "Matthias Johanna Andreas Theresa Christoph Viktoria Philipp Barbara Dominik").split()
LAST_DE = ("Berghammer Dornauer Eibensteiner Fasching Grillparz Haselsteiner Innerhofer Kaltenegger "
           "Lechleitner Moosbrugger Niederwieser Obermoser Pichlmair Raffeiner Schwaighofer Thalhammer "
           "Unterweger Wallnöfer Zangerle Aichhorn").split()
FIRST_EN = ("Amelia Callum Beatrice Dominic Eleanor Fergus Georgina Hamish Isla Jonathan Kirsty Lachlan "
            "Maeve Nathaniel Olive Patrick Rosalind Stuart Tabitha Wilfred").split()
LAST_EN = ("Ashdown Blackmoor Carrington Dunmore Ellingham Fairclough Greystone Hollingway Ingleby "
           "Kirkham Larkfield Merriweather Netherby Oakhurst Pemberley Ravensdale Silverton Thornbury "
           "Underwood Whitcombe").split()

TEST_CARDS = ("4111 1111 1111 1111", "5555 5555 5555 4444", "4012 8888 8888 1881", "5105 1051 0510 5100")


def ascii_name(text: str) -> str:
    text = text.replace("ö", "oe").replace("ä", "ae").replace("ü", "ue").replace("ß", "ss")
    return unicodedata.normalize("NFKD", text).encode("ascii", "ignore").decode().lower()


def email(first: str, last: str, domain: str = "example.com", n: int | None = None) -> str:
    return f"{ascii_name(first)}.{ascii_name(last)}{'' if n is None else n}@{domain}"


class People:
    """Distinct names, in a fixed order."""

    def __init__(self, seed: int) -> None:
        self.rng = random.Random(seed)
        self._pool: dict[str, list[tuple[str, str]]] = {}

    def next(self, country: str = "AT") -> tuple[str, str]:
        key = "EN" if country in ("UK", "GB", "EN") else "DE"
        if key not in self._pool:
            first, last = (FIRST_EN, LAST_EN) if key == "EN" else (FIRST_DE, LAST_DE)
            names = [(f, l) for f in first for l in last]
            self.rng.shuffle(names)
            self._pool[key] = names
        return self._pool[key].pop()


def phone(rng: random.Random, country: str = "AT") -> str:
    if country in ("UK", "GB"):
        return f"+44 20 7946 0{rng.randint(100, 999)}"
    return rng.choice([f"+49 30 23125 {rng.randint(100, 999)}", f"+49 89 99998 {rng.randint(100, 999)}",
                       f"+49 171 39200{rng.randint(10, 99)}"])


def iban(rng: random.Random, country: str = "AT") -> str:
    if country == "DE":
        body = f"9{rng.randint(0, 9999999):07d}{rng.randint(0, 9999999999):010d}"
    elif country in ("UK", "GB"):
        country, body = "GB", f"XXXX{rng.randint(0, 99):06d}{rng.randint(0, 99999999):08d}"
    else:
        body = f"000{rng.randint(10, 99)}{rng.randint(0, 99999999999):011d}"
    digits = "".join(str(int(c, 36)) for c in body + country + "00")
    return f"{country}{98 - int(digits) % 97:02d}{body}"


def iban_spaced(value: str) -> str:
    return " ".join(value[i:i + 4] for i in range(0, len(value), 4))


def svnr(rng: random.Random, born: dt.date) -> str:
    """An Austrian social insurance number's shape with a check digit that is wrong."""
    serial = rng.randint(100, 999)
    date = f"{born:%d%m%y}"
    weights = (3, 7, 9, 5, 8, 4, 2, 1, 6)
    right = sum(int(d) * w for d, w in zip(f"{serial}{date}", weights, strict=True)) % 11
    return f"{serial}{(right + 3) % 10 if right < 10 else 5} {date}"


def steuer_id(rng: random.Random) -> str:
    """A German tax id's shape with a check digit that is wrong."""
    digits = [rng.randint(1, 9), *(rng.randint(0, 9) for _ in range(9))]
    product = 10
    for digit in digits:
        total = (digit + product) % 10 or 10
        product = (2 * total) % 11
    right = (11 - product) % 10
    text = "".join(map(str, digits)) + str((right + 4) % 10)
    return text


def day(offset: int) -> dt.date:
    """A date ``offset`` days before TODAY."""
    return TODAY - dt.timedelta(days=offset)


def month(offset: int) -> dt.date:
    index = TODAY.year * 12 + TODAY.month - 1 - offset
    return dt.date(index // 12, index % 12 + 1, 1)


def aws_key(tail: str) -> str:
    return "AK" + "IA" + tail


def aws_secret(tail: str) -> str:
    return tail[:20] + "/" + tail[20:39]
