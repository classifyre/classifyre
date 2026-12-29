"""An IBAN must be found whatever text follows it on the same line.

Presidio's registry matches case-insensitively, so its IBAN pattern takes the
start of the next word ("Cust", "omer") as more groups of four characters. The
check digits then fail, and its fallback can only drop the last two groups, so
the IBAN is lost. OCR joins a scanned page into one line, which made every IBAN
in a scanned PDF or image invisible.
"""

import pytest

from src.detectors.pii.detector import PIIDetector

from .conftest import requires_presidio

pytestmark = requires_presidio

_FOLLOWERS = (
    " Customer number 50006",
    " thanks",
    " at once",
    "\nCustomer number 50006",
    ". Customer number 50006",
    "",
)

# Valid check digits; countries of different length and with letters in the BBAN.
_IBANS = (
    "AT91 0006 4109 5587 4050",
    "AT910006410955874050",
    "DE89 3704 0044 0532 0130 00",
    "GB82 WEST 1234 5698 7654 32",
    "NL91 ABNA 0417 1643 00",
    "PL61 1090 1014 0000 0712 1981 2874",
)


@pytest.fixture(scope="module")
def detector() -> PIIDetector:
    return PIIDetector()


def _ibans(detector: PIIDetector, text: str) -> list[str]:
    assert detector.analyzer is not None
    results = detector.analyzer.analyze(text=text, language="en", entities=["IBAN_CODE"])
    return [text[r.start : r.end] for r in results if r.score >= 0.7]


@pytest.mark.parametrize("iban", _IBANS)
@pytest.mark.parametrize("follower", _FOLLOWERS)
def test_iban_is_found_whatever_follows_it(detector: PIIDetector, iban: str, follower: str):
    text = f"IBAN {iban}{follower}"
    assert _ibans(detector, text) == [iban]


def test_two_ibans_on_one_line_are_both_found(detector: PIIDetector):
    text = "From AT91 0006 4109 5587 4050 Thanks to DE89 3704 0044 0532 0130 00 Bye"
    assert _ibans(detector, text) == ["AT91 0006 4109 5587 4050", "DE89 3704 0044 0532 0130 00"]


@pytest.mark.parametrize(
    "text",
    [
        # Wrong check digits.
        "IBAN AT92 0006 4109 5587 4050 Customer number",
        # A valid IBAN inside a longer run of digits is not an IBAN.
        "Ref AT9100064109558740501234",
        # Unknown country code.
        "IBAN XX91 0006 4109 5587 4050 Customer",
    ],
)
def test_no_iban_where_there_is_none(detector: PIIDetector, text: str):
    assert _ibans(detector, text) == []


@pytest.mark.asyncio
async def test_detect_reports_the_iban_only(detector: PIIDetector):
    results = await detector.detect("IBAN AT91 0006 4109 5587 4050 Customer number 50006")
    ibans = [r.matched_content for r in results if r.finding_type == "IBAN_CODE"]
    assert ibans == ["AT91 0006 4109 5587 4050"]
