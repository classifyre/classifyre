"""Verify PII detector installs custom spaCy model URLs via `uv pip install` (not `pip`)."""

from __future__ import annotations

import sys
from types import SimpleNamespace

import pytest

from src.detectors.pii.detector import PIIDetector
from src.models.generated_detectors import PIIDetectorConfig


def test_spacy_model_url_installs_via_uv_without_pip(monkeypatch: pytest.MonkeyPatch) -> None:
    calls: list[list[str]] = []
    loaded = {"installed": False}
    fake_nlp = SimpleNamespace(max_length=1_000_000)

    def fake_load(name: str) -> SimpleNamespace:
        if not loaded["installed"]:
            raise OSError(f"Can't find model '{name}'")
        return fake_nlp

    def fake_run(cmd: list[str], **_kwargs: object) -> SimpleNamespace:
        calls.append(cmd)
        loaded["installed"] = True
        return SimpleNamespace(returncode=0)

    class _FakeSpacyNlpEngine:
        def __init__(self, models: object, ner_model_configuration: object) -> None:
            self.models = models
            self.ner_model_configuration = ner_model_configuration
            self.nlp: dict[str, object] = {}

    fake_spacy = SimpleNamespace(load=fake_load)
    fake_nlp_engine_mod = SimpleNamespace(
        NerModelConfiguration=lambda **kw: kw,
        SpacyNlpEngine=_FakeSpacyNlpEngine,
    )
    fake_ner_config_mod = SimpleNamespace(
        MODEL_TO_PRESIDIO_ENTITY_MAPPING={},
        LOW_SCORE_ENTITY_NAMES=[],
    )

    monkeypatch.setattr(
        "src.detectors.pii.detector.shutil.which",
        lambda name: "/usr/local/bin/uv" if name == "uv" else None,
    )
    monkeypatch.setattr("src.detectors.pii.detector.subprocess.run", fake_run)
    monkeypatch.setattr(
        "src.detectors.pii.detector.importlib.import_module",
        lambda name: fake_spacy if name == "spacy" else __import__(name),
    )
    monkeypatch.setattr(
        "src.detectors.pii.detector.require_module",
        lambda name, *_a, **_kw: (
            fake_nlp_engine_mod if name.endswith(".nlp_engine") else fake_ner_config_mod
        ),
    )

    detector = PIIDetector.__new__(PIIDetector)
    cfg = PIIDetectorConfig(
        spacy_model="en_custom_test_sm",
        spacy_model_url="https://example.invalid/en_custom_test_sm-1.0.0-py3-none-any.whl",
    )
    detector.config = cfg
    detector._cfg = cfg

    engine = detector._build_nlp_engine(SimpleNamespace())
    assert engine is not None
    assert calls == [
        [
            "/usr/local/bin/uv",
            "pip",
            "install",
            "--python",
            sys.executable,
            "https://example.invalid/en_custom_test_sm-1.0.0-py3-none-any.whl",
        ]
    ]


def test_spacy_model_url_raises_clear_error_when_uv_missing(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    fake_spacy = SimpleNamespace(load=lambda name: (_ for _ in ()).throw(OSError(name)))
    monkeypatch.setattr("src.detectors.pii.detector.shutil.which", lambda _name: None)
    monkeypatch.setattr(
        "src.detectors.pii.detector.importlib.import_module",
        lambda name: fake_spacy if name == "spacy" else __import__(name),
    )

    detector = PIIDetector.__new__(PIIDetector)
    cfg = PIIDetectorConfig(
        spacy_model="en_custom_test_sm",
        spacy_model_url="https://example.invalid/en_custom_test_sm-1.0.0-py3-none-any.whl",
    )
    detector.config = cfg
    detector._cfg = cfg

    with pytest.raises(RuntimeError, match="`uv` is not on PATH"):
        detector._build_nlp_engine(SimpleNamespace())
