"""IBAN recogniser that is not thrown off by the word after an IBAN.

Presidio's registry matches every pattern case-insensitively. Its IBAN pattern
reads groups of four letters or digits, so in "AT91 0006 4109 5587 4050
Customer" it takes "Cust" and "omer" as two more groups. The check digits of
that match fail, and its fallback can only drop the last two groups, so the
IBAN is lost. OCR joins a scanned page into one line, so this hit nearly every
IBAN in scanned documents.

This recogniser finds where an IBAN may start, then keeps the longest prefix
that has exactly the format of its country (Presidio's ``regex_per_country``,
which fixes the length) and valid check digits. Whatever follows is ignored.

Import only after ``presidio_analyzer`` is known to be installed.
"""

from __future__ import annotations

import re
from typing import Any

from presidio_analyzer import EntityRecognizer, RecognizerResult
from presidio_analyzer.predefined_recognizers import IbanRecognizer
from presidio_analyzer.predefined_recognizers.generic.iban_patterns import regex_per_country

# Country code and check digits, then up to 30 more characters (the longest
# IBAN has 34), each optionally preceded by a space or dash.
_CANDIDATE = re.compile(r"(?<![A-Za-z0-9])[A-Za-z]{2}[0-9]{2}(?:[ -]?[A-Za-z0-9]){1,30}")
_SEPARATORS = re.compile(r"[ -]")
_COUNTRY_FORMATS = {country: re.compile(pattern) for country, pattern in regex_per_country.items()}


class PrefixIbanRecognizer(IbanRecognizer):  # type: ignore[misc]
    """IBAN recogniser that trims a match to its country's IBAN format."""

    # Set by Presidio's untyped base classes.
    name: str
    patterns: list[Any]

    def analyze(
        self,
        text: str,
        entities: list[str],
        nlp_artifacts: Any = None,
        regex_flags: int | None = None,
    ) -> list[Any]:
        results: list[Any] = []
        position = 0
        while (match := _CANDIDATE.search(text, position)) is not None:
            found = self._longest_iban(text, match.start(), match.end())
            if found is None:
                position = match.start() + 1
                continue
            end, score = found
            results.append(self._result(match.start(), end, score, regex_flags))
            position = end
        return results

    def _longest_iban(self, text: str, start: int, end: int) -> tuple[int, float] | None:
        """Return the end and score of the longest valid IBAN in ``text[start:end]``."""
        country_format = _COUNTRY_FORMATS.get(text[start : start + 2].upper())
        if country_format is None:
            return None
        for cut in range(end, start + 4, -1):
            if not text[cut - 1].isalnum():
                continue
            # An IBAN cannot be the head of a longer run of letters and digits.
            if cut < len(text) and text[cut].isalnum():
                continue
            candidate = text[start:cut]
            if country_format.fullmatch(_SEPARATORS.sub("", candidate).upper()) is None:
                continue
            validation = self.validate_result(candidate)
            if validation is False:
                continue
            # None: valid only once upper-cased, so keep the pattern's own score.
            score = EntityRecognizer.MAX_SCORE if validation else self.patterns[0].score
            return cut, score
        return None

    def _result(self, start: int, end: int, score: float, regex_flags: int | None) -> Any:
        pattern = self.patterns[0]
        explanation = self.build_regex_explanation(
            self.name,
            pattern.name,
            _CANDIDATE.pattern,
            score,
            score == EntityRecognizer.MAX_SCORE,
            regex_flags or self.global_regex_flags,
        )
        return RecognizerResult(
            entity_type=self.supported_entities[0],
            start=start,
            end=end,
            score=score,
            analysis_explanation=explanation,
            recognition_metadata={
                RecognizerResult.RECOGNIZER_NAME_KEY: self.name,
                RecognizerResult.RECOGNIZER_IDENTIFIER_KEY: self.id,
            },
        )
