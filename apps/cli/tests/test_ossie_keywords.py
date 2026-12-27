"""The API quotes names in Ossie files with the words this compiler reserves."""

import json
import re
from pathlib import Path

from src.query.semantic._ossie.expander import Sql

WORDS = Path(__file__).parents[2] / "api" / "src" / "standards" / "ossie-keywords.json"


def test_the_api_quotes_the_same_words() -> None:
    reserved = {*Sql.Generator.RESERVED_KEYWORDS, *Sql.Tokenizer.KEYWORDS}
    plain = {w.lower() for w in reserved if re.fullmatch(r"[A-Za-z_][A-Za-z0-9_]*", w)}
    assert json.loads(WORDS.read_text(encoding="utf-8")) == sorted(plain)
