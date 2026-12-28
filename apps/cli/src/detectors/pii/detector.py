"""PII detector powered by Microsoft Presidio."""

import asyncio
import bisect
import importlib
import logging
import re
import shutil
import subprocess
import sys
import warnings
from collections.abc import Iterator
from dataclasses import dataclass
from typing import Any, ClassVar

from ...models.generated_detectors import DetectorConfig, PIIDetectorConfig, Severity
from ...models.generated_single_asset_scan_results import DetectionResult, DetectorType, Location
from ...utils.process_secrets import child_environment
from ..base import BaseDetector
from ..dependencies import MissingDependencyError, require_module

logger = logging.getLogger(__name__)

_PRESIDIO_LOG_FILTER_INSTALLED = False


def _unwrap_int(value: Any) -> int | None:
    """Unwrap a generated RootModel[int] config field to a plain int.

    Numeric fields with constraints (chunk_size, chunk_overlap, max_length) are
    generated as RootModel[int] wrappers. A wrapper instance is truthy and is
    not an int, so `if not value` never short-circuits and any arithmetic or
    comparison against it raises TypeError. Both failure modes are silent: the
    detector fails per page while the run still reports success.
    """
    unwrapped = getattr(value, "root", value)
    return unwrapped if isinstance(unwrapped, int) else None


class _PresidioNoiseFilter(logging.Filter):
    """Suppresses noisy but harmless Presidio initialization warnings."""

    _SUPPRESSED = (
        "Recognizer not added to registry because language is not supported by registry",
        "model_to_presidio_entity_mapping is missing from configuration",
        "low_score_entity_names is missing from configuration",
        "labels_to_ignore is missing from configuration",
        "Fetching all recognizers for language",
    )

    def filter(self, record: logging.LogRecord) -> bool:
        msg = record.getMessage()
        if any(s in msg for s in self._SUPPRESSED):
            return False
        if "Entity " in msg and (
            "is not mapped to a Presidio entity" in msg
            or "doesn't have the corresponding recognizer in language" in msg
        ):
            return False
        return True


@dataclass(frozen=True)
class _TabularCell:
    row_index: int
    column_name: str
    value: str


class PIIDetector(BaseDetector):
    """
    PII detector powered by Microsoft Presidio.

    Detects personally identifiable information across global and regional entity types,
    covering all built-in Presidio recognizers plus optional ad-hoc custom recognizers
    defined in configuration.

    Supported regions: Global, USA, UK, Spain, Italy, Singapore, Australia, India,
    Finland, Poland, DACH (Germany / Austria / Switzerland).
    """

    detector_type = "pii"
    detector_name = "pii"

    # All entity types supported by built-in Presidio recognizers.
    _ALL_SUPPORTED_ENTITIES: ClassVar[set[str]] = {
        # Global
        "CREDIT_CARD",
        "CRYPTO",
        "DATE_TIME",
        "EMAIL_ADDRESS",
        "IBAN_CODE",
        "IP_ADDRESS",
        "NRP",
        "LOCATION",
        "PERSON",
        "PHONE_NUMBER",
        "MEDICAL_LICENSE",
        "URL",
        # USA
        "US_BANK_NUMBER",
        "US_DRIVER_LICENSE",
        "US_ITIN",
        "US_PASSPORT",
        "US_SSN",
        # UK
        "UK_NHS",
        # Spain
        "ES_NIF",
        "ES_NIE",
        # Italy
        "IT_FISCAL_CODE",
        "IT_DRIVER_LICENSE",
        "IT_VAT_CODE",
        "IT_PASSPORT",
        "IT_IDENTITY_CARD",
        # Singapore
        "SG_NRIC_FIN",
        "SG_UEN",
        # Australia
        "AU_ABN",
        "AU_ACN",
        "AU_TFN",
        "AU_MEDICARE",
        # India
        "IN_PAN",
        "IN_AADHAAR",
        "IN_VEHICLE_REGISTRATION",
        "IN_VOTER",
        # Finland
        "FI_PERSONAL_IDENTITY_CODE",
        # Poland
        "PL_PESEL",
        # DACH
        "AT_SVNR",
        "CH_AHV",
        "DE_TAX_ID",
        "EU_NATIONAL_ID",
    }

    # Entity types that carry low signal in structured column values unless the column
    # explicitly indicates free text (e.g. description, notes, body).
    _NON_TEXT_ENTITY_TYPES: ClassVar[set[str]] = {"PERSON", "LOCATION", "DATE_TIME", "NRP"}

    # Maps individual column-name tokens to the entity types relevant for that column.
    _COLUMN_ENTITY_HINTS: ClassVar[dict[str, set[str]]] = {
        "email": {"EMAIL_ADDRESS"},
        "mail": {"EMAIL_ADDRESS"},
        "phone": {"PHONE_NUMBER"},
        "mobile": {"PHONE_NUMBER"},
        "tel": {"PHONE_NUMBER"},
        "telephone": {"PHONE_NUMBER"},
        "fax": {"PHONE_NUMBER"},
        "name": {"PERSON"},
        "person": {"PERSON"},
        # A "contact" column holds whoever to reach and how: a name, an e-mail
        # address or a phone number, often one of each across rows.
        "contact": {"PERSON", "EMAIL_ADDRESS", "PHONE_NUMBER"},
        "address": {"LOCATION"},
        "location": {"LOCATION"},
        "city": {"LOCATION"},
        "state": {"LOCATION"},
        "country": {"LOCATION"},
        "postal": {"LOCATION"},
        "postcode": {"LOCATION"},
        "zipcode": {"LOCATION"},
        "zip": {"LOCATION"},
        "ip": {"IP_ADDRESS"},
        "ssn": {"US_SSN"},
        "passport": {"US_PASSPORT"},
        "driver": {"US_DRIVER_LICENSE"},
        "license": {"US_DRIVER_LICENSE"},
        "iban": {"IBAN_CODE"},
        "svnr": {"AT_SVNR"},
        "ahv": {"CH_AHV"},
        "tax": {"DE_TAX_ID"},
        "national": {"EU_NATIONAL_ID"},
        "card": {"CREDIT_CARD"},
        "credit": {"CREDIT_CARD"},
        "crypto": {"CRYPTO"},
        "wallet": {"CRYPTO"},
        "url": {"URL"},
        "uri": {"URL"},
        "website": {"URL"},
        "nhs": {"UK_NHS"},
        "medicare": {"AU_MEDICARE"},
        "tfn": {"AU_TFN"},
        "abn": {"AU_ABN"},
        "acn": {"AU_ACN"},
        "pan": {"IN_PAN"},
        "aadhaar": {"IN_AADHAAR"},
        "nric": {"SG_NRIC_FIN"},
        "fin": {"SG_NRIC_FIN"},
        "uen": {"SG_UEN"},
        "pesel": {"PL_PESEL"},
        "nif": {"ES_NIF"},
        "nie": {"ES_NIE"},
        "medical": {"MEDICAL_LICENSE"},
    }

    _FREE_TEXT_COLUMN_TOKENS: ClassVar[set[str]] = {
        "text",
        "body",
        "content",
        "description",
        "message",
        "comment",
        "comments",
        "note",
        "notes",
        "summary",
        "details",
        "bio",
    }
    _NAME_COLUMN_TOKENS: ClassVar[set[str]] = {
        "name",
        "first",
        "last",
        "middle",
        "full",
        "person",
        "contact",
    }
    _EMAIL_COLUMN_TOKENS: ClassVar[set[str]] = {"email", "mail"}
    _PHONE_COLUMN_TOKENS: ClassVar[set[str]] = {"phone", "mobile", "tel", "telephone", "fax"}
    _ADDRESS_COLUMN_TOKENS: ClassVar[set[str]] = {
        "address",
        "street",
        "city",
        "state",
        "country",
        "postal",
        "postcode",
        "zipcode",
        "zip",
        "location",
    }
    _URL_COLUMN_TOKENS: ClassVar[set[str]] = {"url", "uri", "website", "web", "link", "domain"}
    _ID_COLUMN_TOKENS: ClassVar[set[str]] = {"id", "uuid", "guid", "key", "source", "row"}

    _TABULAR_ROW_RE: ClassVar[re.Pattern[str]] = re.compile(r"^row_(\d+):$")
    _TABULAR_CELL_RE: ClassVar[re.Pattern[str]] = re.compile(r"^  ([^:]+):(?: ?(.*))?$")
    _TABULAR_CONTINUATION_RE: ClassVar[re.Pattern[str]] = re.compile(r"^    (.*)$")

    # spaCy's own ceiling when nlp.max_length is not overridden.
    _SPACY_DEFAULT_MAX_LENGTH: ClassVar[int] = 1_000_000

    # Window used when a page exceeds the spaCy ceiling and no chunk_size is
    # configured. The parser/NER need roughly 1GB of scratch memory per 100k
    # characters, so 200k caps peak usage near 2GB no matter how large the page
    # is -- whereas simply raising nlp.max_length scales memory with file size
    # (a 1.4M-char page would need ~14GB).
    _AUTO_CHUNK_CHARS: ClassVar[int] = 200_000
    _AUTO_CHUNK_OVERLAP: ClassVar[int] = 512

    def __init__(self, config: DetectorConfig | None = None) -> None:
        super().__init__(config)
        self._cfg: PIIDetectorConfig = (
            config if isinstance(config, PIIDetectorConfig) else PIIDetectorConfig()
        )
        self._init_error: MissingDependencyError | None = None
        self.analyzer: Any = None
        self._supported_entities_cache: frozenset[str] | None = None
        try:
            self._initialize_analyzer()
        except MissingDependencyError as exc:
            self._init_error = exc
            logger.warning("Presidio unavailable — PII detector will raise on first use: %s", exc)
        except (FileNotFoundError, OSError) as exc:
            self._init_error = MissingDependencyError(
                "pii",
                ["privacy", "detectors"],
                f"Presidio installation is incomplete (missing data files): {exc}",
            )
            logger.warning(
                "Presidio data files missing — PII detector will raise on first use: %s", exc
            )

    # ------------------------------------------------------------------
    # Initialization
    # ------------------------------------------------------------------

    @staticmethod
    def _patch_tldextract_offline() -> None:
        # tldextract ignores the TLDEXTRACT_CACHE env var; without explicit config it
        # downloads the public suffix list on first use, hanging pods with no egress.
        # Replace the module-level extract instance with an offline one (bundled PSL)
        # before Presidio's UrlRecognizer is loaded so it never makes a network call.
        try:
            import tldextract as _tl  # type: ignore[import-not-found, import-untyped]

            offline = _tl.TLDExtract(
                suffix_list_urls=(),
                fallback_to_snapshot=True,
            )
            offline("example.com")  # force PSL load from bundled snapshot
            _tl.extract = offline
        except Exception as exc:
            logger.debug("tldextract offline patch skipped: %s", exc)

    def _initialize_analyzer(self) -> None:
        """Build the Presidio AnalyzerEngine with NLP engine and custom recognizers."""
        global _PRESIDIO_LOG_FILTER_INSTALLED  # noqa: PLW0603

        with warnings.catch_warnings():
            warnings.filterwarnings(
                "ignore",
                message=r"`torch\.jit\.script` is deprecated\..*",
                category=DeprecationWarning,
            )

            self._patch_tldextract_offline()

            if not _PRESIDIO_LOG_FILTER_INSTALLED:
                logging.getLogger("presidio-analyzer").addFilter(_PresidioNoiseFilter())
                _PRESIDIO_LOG_FILTER_INSTALLED = True

            presidio_module = require_module(
                "presidio_analyzer",
                "pii",
                ["privacy", "detectors"],
            )
            AnalyzerEngine = presidio_module.AnalyzerEngine  # noqa: N806

            nlp_engine = self._build_nlp_engine(presidio_module)
            if nlp_engine is not None:
                self.analyzer = AnalyzerEngine(nlp_engine=nlp_engine, supported_languages=["en"])
            else:
                self.analyzer = AnalyzerEngine()

            self._replace_iban_recognizer()
            self._register_regional_recognizers(presidio_module)
            self._register_custom_recognizers(presidio_module)
            self._probe_phone_recognizer()

            self._supported_entities_cache = frozenset(self.analyzer.get_supported_entities())
            logger.debug(
                "PII detector initialized — %d built-in entity types, %d custom recognizers",
                len(self._supported_entities_cache),
                len(getattr(self.config, "custom_recognizers", None) or []),
            )

    def _build_nlp_engine(self, presidio_module: Any) -> Any | None:
        """Return a SpacyNlpEngine for the configured model, or None to use the default."""
        try:
            spacy = importlib.import_module("spacy")
        except ImportError:
            logger.warning("spaCy not available; using default Presidio NLP engine")
            return None

        cfg_model: str = getattr(self.config, "spacy_model", None) or "en_core_web_sm"
        cfg_model_url: str | None = getattr(self.config, "spacy_model_url", None)

        if cfg_model_url:
            try:
                spacy.load(cfg_model)
            except OSError:
                uv = shutil.which("uv")
                if not uv:
                    raise RuntimeError(
                        f"Cannot install spaCy model '{cfg_model}' from {cfg_model_url}: "
                        "`uv` is not on PATH."
                    ) from None
                logger.info(
                    "spaCy model '%s' not found; installing from %s via uv",
                    cfg_model,
                    cfg_model_url,
                )
                subprocess.run(
                    [uv, "pip", "install", "--python", sys.executable, cfg_model_url],
                    env=child_environment(),
                    check=True,
                    capture_output=True,
                )
                importlib.invalidate_caches()

        try:
            nlp = spacy.load(cfg_model)
        except OSError:
            logger.warning("spaCy model '%s' not found; using default NLP engine", cfg_model)
            return None

        spacy_max_length = _unwrap_int(getattr(self._cfg, "max_length", None))
        if spacy_max_length is not None:
            nlp.max_length = spacy_max_length
            logger.debug("Set spaCy nlp.max_length = %d", spacy_max_length)

        nlp_engine_module = require_module(
            "presidio_analyzer.nlp_engine",
            "pii",
            ["privacy", "detectors"],
        )
        ner_config_module = require_module(
            "presidio_analyzer.nlp_engine.ner_model_configuration",
            "pii",
            ["privacy", "detectors"],
        )

        ner_config = nlp_engine_module.NerModelConfiguration(
            labels_to_ignore=[
                "CARDINAL",
                "ORDINAL",
                "QUANTITY",
                "FAC",
                "WORK_OF_ART",
                "PRODUCT",
                "EVENT",
                "LAW",
                "LANGUAGE",
                "PERCENT",
                "MONEY",
            ],
            model_to_presidio_entity_mapping=ner_config_module.MODEL_TO_PRESIDIO_ENTITY_MAPPING,
            low_score_entity_names=ner_config_module.LOW_SCORE_ENTITY_NAMES,
        )
        nlp_engine = nlp_engine_module.SpacyNlpEngine(
            models=[{"lang_code": "en", "model_name": cfg_model}],
            ner_model_configuration=ner_config,
        )
        nlp_engine.nlp = {"en": nlp}
        logger.debug("Loaded spaCy model '%s'", cfg_model)
        return nlp_engine

    # Regional recognizers Presidio ships but scopes to their own language, so an
    # `supported_languages=["en"]` registry silently drops them (the "Recognizer
    # not added to registry" warning is filtered out by _PresidioNoiseFilter).
    # Every entity advertised in _ALL_SUPPORTED_ENTITIES has to be re-registered
    # against "en" or it can never produce a finding, no matter what the preset
    # asks for. Analysis always runs with language="en".
    _REGIONAL_RECOGNIZER_CLASS_NAMES: ClassVar[tuple[str, ...]] = (
        # Spain
        "EsNifRecognizer",
        "EsNieRecognizer",
        # Italy
        "ItFiscalCodeRecognizer",
        "ItDriverLicenseRecognizer",
        "ItVatCodeRecognizer",
        "ItPassportRecognizer",
        "ItIdentityCardRecognizer",
        # Singapore
        "SgFinRecognizer",
        "SgUenRecognizer",
        # Australia
        "AuAbnRecognizer",
        "AuAcnRecognizer",
        "AuTfnRecognizer",
        "AuMedicareRecognizer",
        # India
        "InPanRecognizer",
        "InAadhaarRecognizer",
        "InVehicleRegistrationRecognizer",
        "InVoterRecognizer",
        # Finland
        "FiPersonalIdentityCodeRecognizer",
        # Poland
        "PlPeselRecognizer",
    )

    # DACH and EU identifiers Presidio has no recognizer for at all. Each pattern
    # is deliberately anchored on a checkable structure and paired with context
    # words, because a bare run of digits is far too common to flag on its own.
    #
    # Scores are chosen against Presidio's LemmaContextAwareEnhancer, which adds
    # 0.35 when a context word sits near the match, and the detector's default
    # confidence_threshold of 0.7. A structurally weak pattern therefore scores
    # 0.4: on its own it stays below the threshold and is suppressed, and only a
    # nearby context word lifts it to 0.75 and reports it. Anything lower could
    # never surface at all; anything higher would fire on bare digit runs.
    _DACH_PATTERN_SPECS: ClassVar[
        tuple[tuple[str, str, tuple[tuple[str, str, float], ...], tuple[str, ...]], ...]
    ] = (
        (
            "AT_SVNR",
            "Austrian social insurance number (SVNR)",
            # NNNN DDMMYY — a 4-digit serial (last digit is a check digit)
            # followed by the holder's date of birth.
            (("svnr (needs context)", r"\b\d{4}[ /]?\d{2}[01]\d{3}\b", 0.4),),
            ("svnr", "sozialversicherung", "sozialversicherungsnummer", "versicherungsnummer"),
        ),
        (
            "CH_AHV",
            "Swiss social security number (AHV/AVS)",
            # Always begins with the 756 country prefix, so this one is safe to
            # score highly on structure alone.
            (("ahv (strong)", r"\b756[.\s]?\d{4}[.\s]?\d{4}[.\s]?\d{2}\b", 0.7),),
            ("ahv", "avs", "ahv-nummer", "sozialversicherung", "versichertennummer"),
        ),
        (
            "DE_TAX_ID",
            "German tax identification number (Steuer-IdNr)",
            # 11 digits, never leading zero.
            (("steuer-idnr (needs context)", r"\b[1-9]\d{2}[ /]?\d{4}[ /]?\d{4}\b", 0.4),),
            ("steuer", "steuernummer", "steuer-idnr", "steueridentifikationsnummer", "tax id"),
        ),
        (
            "EU_NATIONAL_ID",
            "Generic EU national identity number",
            (("eu national id (needs context)", r"\b[A-Z]{2}[ -]?\d{6,12}\b", 0.4),),
            ("national id", "identity card", "personalausweis", "ausweisnummer", "id number"),
        ),
    )

    def _register_regional_recognizers(self, presidio_module: Any) -> None:
        """Re-register language-scoped and missing regional recognizers under "en"."""
        if self.analyzer is None:
            return

        predefined = importlib.import_module("presidio_analyzer.predefined_recognizers")
        already_supported = set(self.analyzer.get_supported_entities())

        for class_name in self._REGIONAL_RECOGNIZER_CLASS_NAMES:
            recognizer_class = getattr(predefined, class_name, None)
            if recognizer_class is None:
                logger.debug("Presidio recognizer %s not available; skipping", class_name)
                continue
            try:
                recognizer = recognizer_class(supported_language="en")
            except Exception as exc:
                logger.debug("Could not instantiate %s: %s", class_name, exc)
                continue
            # Never double-register: a duplicate recognizer reports every match twice.
            if already_supported.issuperset(recognizer.supported_entities):
                continue
            self.analyzer.registry.add_recognizer(recognizer)
            already_supported.update(recognizer.supported_entities)

        PatternRecognizer = presidio_module.PatternRecognizer  # noqa: N806
        Pattern = presidio_module.Pattern  # noqa: N806

        for entity, name, pattern_specs, context in self._DACH_PATTERN_SPECS:
            if entity in already_supported:
                continue
            self.analyzer.registry.add_recognizer(
                PatternRecognizer(
                    supported_entity=entity,
                    name=name,
                    supported_language="en",
                    patterns=[
                        Pattern(name=pattern_name, regex=regex, score=score)
                        for pattern_name, regex, score in pattern_specs
                    ],
                    context=list(context),
                )
            )
            already_supported.add(entity)

    def _replace_iban_recognizer(self) -> None:
        """Swap Presidio's IBAN recognizer for one that ignores the word after an IBAN."""
        if self.analyzer is None:
            return
        from src.detectors.pii.iban import PrefixIbanRecognizer

        registry = self.analyzer.registry
        registry.recognizers = [
            recognizer
            for recognizer in registry.recognizers
            if "IBAN_CODE" not in recognizer.supported_entities
        ]
        registry.add_recognizer(PrefixIbanRecognizer(supported_language="en"))

    def _register_custom_recognizers(self, presidio_module: Any) -> None:
        """Add ad-hoc recognizers from config to the analyzer registry."""
        custom_recognizers = getattr(self.config, "custom_recognizers", None) or []
        if not custom_recognizers:
            return

        PatternRecognizer = presidio_module.PatternRecognizer  # noqa: N806
        Pattern = presidio_module.Pattern  # noqa: N806

        for rec in custom_recognizers:
            raw_patterns = getattr(rec.patterns, "root", rec.patterns) or []
            patterns = [Pattern(name=p.name, regex=p.regex, score=p.score) for p in raw_patterns]
            raw_deny_list = getattr(rec.deny_list, "root", rec.deny_list)
            deny_list = list(raw_deny_list) if raw_deny_list else None
            context = list(rec.context) if rec.context else None

            recognizer = PatternRecognizer(
                supported_entity=rec.supported_entity,
                name=rec.name,
                supported_language=rec.supported_language or "en",
                patterns=patterns or None,
                deny_list=deny_list,
                context=context,
            )
            self.analyzer.registry.add_recognizer(recognizer)
            logger.debug(
                "Registered custom recognizer '%s' → entity '%s'",
                rec.name,
                rec.supported_entity,
            )

    def _probe_phone_recognizer(self) -> None:
        """Verify phonenumbers regional data loads correctly; remove PhoneRecognizer if broken.

        phonenumbers >=9 uses __import__ with level=1 for lazy region loading, which can fail
        in certain execution contexts (e.g. frozen environments, some uv/venv setups).
        Probing once at init avoids per-call ModuleNotFoundError spam.
        """
        if self.analyzer is None:
            return
        try:
            import phonenumbers

            phonenumbers.parse("+12025551234", None)
        except ModuleNotFoundError as exc:
            logger.warning(
                "phonenumbers regional data unavailable (%s) — PHONE_NUMBER entity disabled", exc
            )
            self.analyzer.registry.recognizers = [
                r for r in self.analyzer.registry.recognizers if "phone" not in r.name.lower()
            ]
            self._ALL_SUPPORTED_ENTITIES = self._ALL_SUPPORTED_ENTITIES - {"PHONE_NUMBER"}
            if self._supported_entities_cache is not None:
                self._supported_entities_cache = self._supported_entities_cache - frozenset(
                    {"PHONE_NUMBER"}
                )
        except Exception:
            pass

    # ------------------------------------------------------------------
    # Entity filtering
    # ------------------------------------------------------------------

    def _enabled_entities(self) -> set[str] | None:
        """Return the set of enabled Presidio entity types, or None for all."""
        configured = self._cfg.enabled_patterns
        if not configured:
            return None
        normalized = {str(p).strip().upper() for p in configured if str(p).strip()}
        return normalized or None

    def _is_entity_enabled(self, entity_type: str) -> bool:
        enabled = self._enabled_entities()
        return True if enabled is None else entity_type.upper() in enabled

    # ------------------------------------------------------------------
    # Tabular column heuristics
    # ------------------------------------------------------------------

    def _normalize_column_name(self, column_name: str) -> str:
        # camelCase and PascalCase are words too (FirstName, MobilePhone,
        # HTTPReferrerURL): CRM exports name their columns that way.
        split = re.sub(r"(?<=[a-z0-9])(?=[A-Z])|(?<=[A-Z])(?=[A-Z][a-z])", " ", column_name)
        return re.sub(r"[^a-z0-9]+", " ", split.lower()).strip()

    def _column_tokens(self, column_name: str) -> set[str]:
        normalized = self._normalize_column_name(column_name)
        return {t for t in normalized.split() if t}

    def _is_free_text_column(self, column_name: str) -> bool:
        return bool(self._column_tokens(column_name) & self._FREE_TEXT_COLUMN_TOKENS)

    def _allowed_entities_for_column(self, column_name: str) -> set[str]:
        """Return the Presidio entity types that are relevant for this column name."""
        enabled = self._enabled_entities() or self._ALL_SUPPORTED_ENTITIES
        tokens = self._column_tokens(column_name)

        if not tokens:
            return enabled - self._NON_TEXT_ENTITY_TYPES

        if tokens & self._FREE_TEXT_COLUMN_TOKENS:
            return enabled

        allowed: set[str] = set()
        for token in tokens:
            allowed.update(self._COLUMN_ENTITY_HINTS.get(token, set()))

        if tokens & self._NAME_COLUMN_TOKENS and "company" not in tokens:
            allowed.add("PERSON")
        if tokens & self._EMAIL_COLUMN_TOKENS:
            allowed.add("EMAIL_ADDRESS")
        if tokens & self._PHONE_COLUMN_TOKENS:
            allowed.add("PHONE_NUMBER")
        if tokens & self._ADDRESS_COLUMN_TOKENS:
            allowed.add("LOCATION")

        if allowed:
            return allowed & enabled

        if tokens & self._URL_COLUMN_TOKENS:
            return {"IP_ADDRESS", "URL"} & enabled

        if tokens & self._ID_COLUMN_TOKENS:
            return set()

        return enabled - self._NON_TEXT_ENTITY_TYPES

    def _is_entity_allowed_for_column(self, entity_type: str, column_name: str) -> bool:
        allowed = self._allowed_entities_for_column(column_name)
        if not allowed:
            return False
        entity_upper = entity_type.upper()
        if entity_upper not in self._ALL_SUPPORTED_ENTITIES:
            # Custom entity: allow in free-text columns when no pattern filter is active.
            return self._enabled_entities() is None and self._is_free_text_column(column_name)
        return entity_upper in allowed

    # ------------------------------------------------------------------
    # Presidio analysis
    # ------------------------------------------------------------------

    def _analyze_content(self, content: str, *, entities: list[str] | None = None) -> list[Any]:
        """Analyze *content*, splitting it first if it would overflow spaCy.

        This is the single chokepoint every caller goes through -- full-text
        pages, individual tabular cells, and pre-chunked windows alike -- so the
        oversize guard lives here rather than at any one call site. A page that
        arrives already chunked passes straight through.
        """
        if self.analyzer is None:
            if self._init_error is not None:
                raise self._init_error
            return []
        if len(content) > self._spacy_char_limit():
            return self._analyze_oversized(content, entities=entities)
        return self._analyze_once(content, entities=entities)

    def _analyze_oversized(self, content: str, *, entities: list[str] | None) -> list[Any]:
        """Analyze text past the spaCy ceiling window by window, merged into one result set.

        Results are re-based onto absolute offsets in *content* and deduped
        across the overlap, keeping the highest-scoring hit for each span.
        """
        merged: dict[tuple[str, int, int], Any] = {}
        for chunk, offset in self._auto_chunks(content):
            for result in self._analyze_once(chunk, entities=entities):
                result.start += offset
                result.end += offset
                key = (result.entity_type, result.start, result.end)
                existing = merged.get(key)
                if existing is None or result.score > existing.score:
                    merged[key] = result
        return sorted(merged.values(), key=lambda r: (r.start, r.end))

    def _analyze_once(self, content: str, *, entities: list[str] | None = None) -> list[Any]:
        """One Presidio pass over text already known to fit the spaCy window."""
        try:
            return self.analyzer.analyze(text=content, language="en", entities=entities)
        except ModuleNotFoundError as exc:
            if "phonenumbers" in str(exc):
                logger.warning("phonenumbers data missing mid-run; disabling PHONE_NUMBER entity")
                self._probe_phone_recognizer()
                # Retry without the now-removed phone recognizer
                retry_entities = (
                    [e for e in entities if e != "PHONE_NUMBER"] if entities is not None else None
                )
                try:
                    return self.analyzer.analyze(
                        text=content, language="en", entities=retry_entities
                    )
                except Exception:
                    return []
            logger.error("PII analysis failed: %s", exc)
            logger.exception(exc)
            return []
        except Exception as e:
            logger.error("PII analysis failed: %s", e)
            logger.exception(e)
            return []

    def _analyzer_supported_entities(self) -> frozenset[str]:
        if self._supported_entities_cache is not None:
            return self._supported_entities_cache
        if self.analyzer is None:
            return frozenset()
        self._supported_entities_cache = frozenset(self.analyzer.get_supported_entities())
        return self._supported_entities_cache

    def _analyze_structured_cell(
        self, content: str, *, allowed_entity_types: set[str]
    ) -> list[Any]:
        if not allowed_entity_types or self.analyzer is None:
            if self.analyzer is None and self._init_error is not None:
                raise self._init_error
            return []

        entities = sorted(allowed_entity_types & self._analyzer_supported_entities())
        if not entities:
            return []

        return self._analyze_content(content, entities=entities)

    # ------------------------------------------------------------------
    # Tabular content detection
    # ------------------------------------------------------------------

    def _extract_tabular_cells(self, content: str) -> list[_TabularCell]:
        # Any row header: a page of a sweep starts at its own row (row_101:).
        if not any(self._TABULAR_ROW_RE.match(line) for line in content.splitlines()):
            return []

        cells: list[_TabularCell] = []
        current_row_index: int | None = None
        current_column_name: str | None = None
        current_value_lines: list[str] = []

        def flush_cell() -> None:
            nonlocal current_column_name, current_value_lines
            if current_row_index is None or current_column_name is None:
                current_column_name = None
                current_value_lines = []
                return
            cells.append(
                _TabularCell(
                    row_index=current_row_index,
                    column_name=current_column_name,
                    value="\n".join(current_value_lines).strip(),
                )
            )
            current_column_name = None
            current_value_lines = []

        for line in content.splitlines():
            row_match = self._TABULAR_ROW_RE.match(line)
            if row_match:
                flush_cell()
                current_row_index = int(row_match.group(1))
                continue

            cell_match = self._TABULAR_CELL_RE.match(line)
            if cell_match and current_row_index is not None:
                flush_cell()
                current_column_name = cell_match.group(1).strip()
                current_value_lines = [cell_match.group(2) or ""]
                continue

            continuation_match = self._TABULAR_CONTINUATION_RE.match(line)
            if continuation_match and current_column_name is not None:
                current_value_lines.append(continuation_match.group(1))
                continue

            if current_column_name is not None and line and current_row_index is not None:
                current_value_lines.append(line)
                continue

            if not line:
                flush_cell()

        flush_cell()
        return [cell for cell in cells if cell.value]

    @staticmethod
    def _is_decimal_places(value: str, start: int) -> bool:
        """Whether a match that starts at *start* only covers the digits after the
        point of a number. An average such as 1234.91891891891 has the digits of a
        national id there, checksum and all, by pure chance."""
        return bool(re.fullmatch(r"[-+]?\d+\.\d+(?:[eE][-+]?\d+)?", value)) and start > value.index(
            "."
        )

    def _should_keep_tabular_result(
        self, *, cell: _TabularCell, entity_type: str, matched_content: str
    ) -> bool:
        if entity_type != "PERSON":
            return True
        if not self._is_free_text_column(cell.column_name):
            return True
        token_count = len(re.findall(r"[A-Za-z][A-Za-z'-]*", matched_content))
        return token_count >= 2

    def _dedupe_tabular_findings(self, findings: list[DetectionResult]) -> list[DetectionResult]:
        deduped: dict[tuple[str, str, int | None, str | None], DetectionResult] = {}
        ordered_keys: list[tuple[str, str, int | None, str | None]] = []

        for finding in findings:
            metadata = finding.metadata or {}
            key = (
                finding.finding_type,
                finding.matched_content.strip(),
                metadata.get("tabular_row_index"),
                metadata.get("tabular_column_name"),
            )
            existing = deduped.get(key)
            if existing is None:
                deduped[key] = finding
                ordered_keys.append(key)
            elif finding.confidence > existing.confidence:
                deduped[key] = finding

        return [deduped[k] for k in ordered_keys]

    def _detect_tabular_content(self, content: str) -> list[DetectionResult] | None:
        """Findings of a tabular page, each tagged with its row and column.

        The page is analysed one column at a time: the column's cells become
        one text of ``<column>: <value>`` blocks, and each result is mapped
        back to the cell it falls in. That is one Presidio call per column
        rather than per cell, so pages of any size keep their columns (they
        used to fall back to full text past 200 cells, losing every column,
        so nothing was classified or masked), and every value is read beside
        its column's name — the context that lifts a phone number or a
        national id over the threshold, which a bare cell lacked.
        """
        cells = self._extract_tabular_cells(content)
        if not cells:
            return None

        threshold = self._cfg.confidence_threshold or 0.7
        results: list[DetectionResult] = []
        by_column: dict[str, list[_TabularCell]] = {}
        for cell in cells:
            by_column.setdefault(cell.column_name, []).append(cell)

        for column_name, column_cells in by_column.items():
            allowed = self._allowed_entities_for_column(column_name)
            if not allowed:
                continue
            text, spans = self._column_text(column_name, column_cells)
            value_starts = [start for start, _end in spans]
            for result in self._analyze_structured_cell(text, allowed_entity_types=allowed):
                if not self._is_entity_enabled(result.entity_type):
                    continue
                if not self._is_entity_allowed_for_column(result.entity_type, column_name):
                    continue
                # The cell whose value starts at or before the match; a match
                # starting in the label before a value belongs to that value.
                index = bisect.bisect_right(value_starts, result.start) - 1
                if index < 0 or result.start >= spans[index][1]:
                    index += 1
                if index >= len(spans):
                    continue
                value_start, value_end = spans[index]
                start, end = max(result.start, value_start), min(result.end, value_end)
                if end <= start:
                    continue
                cell = column_cells[index]
                if self._is_decimal_places(text[value_start:value_end], start - value_start):
                    continue
                matched_content = text[start:end]
                if not matched_content.strip() or not self._should_keep_tabular_result(
                    cell=cell,
                    entity_type=result.entity_type,
                    matched_content=matched_content,
                ):
                    continue

                detection = self._build_detection_result(
                    matched_content=matched_content,
                    entity_type=result.entity_type,
                    confidence=result.score,
                    recognition_metadata=result.recognition_metadata,
                    line_number=cell.row_index,
                    start=start - value_start,
                    end=end - value_start,
                    metadata={
                        "tabular_row_index": cell.row_index,
                        "tabular_column_name": cell.column_name,
                    },
                )
                if detection.confidence >= threshold:
                    results.append(detection)

        return self._dedupe_tabular_findings(results)

    @staticmethod
    def _column_text(
        column_name: str, cells: list[_TabularCell]
    ) -> tuple[str, list[tuple[int, int]]]:
        """One column's cells as ``<column>: <value>`` blocks, a blank line
        apart, and where each value starts and ends in that text."""
        parts: list[str] = []
        spans: list[tuple[int, int]] = []
        position = 0
        label = f"{column_name}: "
        for cell in cells:
            start = position + len(label)
            spans.append((start, start + len(cell.value)))
            block = f"{label}{cell.value}\n\n"
            parts.append(block)
            position += len(block)
        return "".join(parts), spans

    # ------------------------------------------------------------------
    # Result construction
    # ------------------------------------------------------------------

    def _build_detection_result(
        self,
        *,
        matched_content: str,
        entity_type: str,
        confidence: float,
        recognition_metadata: dict[str, Any] | None,
        line_number: int,
        start: int,
        end: int,
        metadata: dict[str, Any] | None = None,
    ) -> DetectionResult:
        base_metadata: dict[str, Any] = {
            "recognizer": recognition_metadata.get("recognizer_name", "unknown")
            if recognition_metadata
            else "unknown",
            "entity_type": entity_type,
        }
        if metadata:
            base_metadata.update(metadata)

        return DetectionResult(
            detector_type=DetectorType.PII,
            finding_type=entity_type,
            category="PII",
            severity=self._get_severity_for_entity(entity_type),
            confidence=confidence,
            matched_content=matched_content,
            location=Location(
                path=f"line {line_number}",
                description=f"character range {start}-{end}",
            ),
            metadata=base_metadata,
        )

    def _get_severity_for_entity(self, entity_type: str) -> Severity:
        e = entity_type.upper()

        # An explicit override always wins: a recognizer's severity depends on
        # the corpus, not on its label. A CREDIT_CARD hit is critical in a
        # payments export and noise in an OCR'd court transcript.
        overrides = getattr(self._cfg, "severity_overrides", None) or {}
        if isinstance(overrides, dict):
            override = overrides.get(e) or overrides.get(entity_type)
            if override is not None:
                try:
                    return Severity(str(override).lower())
                except ValueError:
                    logger.warning(
                        "Ignoring invalid severity override '%s' for entity %s",
                        override,
                        e,
                    )

        # Critical — government IDs, financial account numbers, biometric IDs
        if e in {
            "CREDIT_CARD",
            "CRYPTO",
            "IBAN_CODE",
            "US_SSN",
            "US_PASSPORT",
            "US_DRIVER_LICENSE",
            "US_BANK_NUMBER",
            "US_ITIN",
            "UK_NHS",
            "AT_SVNR",
            "CH_AHV",
            "DE_TAX_ID",
            "EU_NATIONAL_ID",
            "ES_NIF",
            "ES_NIE",
            "IT_FISCAL_CODE",
            "IT_PASSPORT",
            "IT_DRIVER_LICENSE",
            "IT_IDENTITY_CARD",
            "SG_NRIC_FIN",
            "AU_TFN",
            "AU_MEDICARE",
            "IN_PAN",
            "IN_AADHAAR",
            "FI_PERSONAL_IDENTITY_CODE",
            "PL_PESEL",
        }:
            return Severity.critical

        # High — contact identifiers, business numbers, less-direct personal IDs
        if e in {
            "EMAIL_ADDRESS",
            "PHONE_NUMBER",
            "IP_ADDRESS",
            "MEDICAL_LICENSE",
            "AU_ABN",
            "AU_ACN",
            "SG_UEN",
            "IT_VAT_CODE",
            "IN_VOTER",
            "IN_VEHICLE_REGISTRATION",
        }:
            return Severity.high

        # Medium — contextual personal information
        if e in {"PERSON", "LOCATION", "DATE_TIME", "NRP", "URL"}:
            return Severity.medium

        # Unknown entity types — including every custom recognizer and anything
        # Presidio adds upstream — default to medium rather than high. Severity
        # is a claim about the label, not about evidence quality, and defaulting
        # unrecognised labels to HIGH inflated the corpus's severity histogram
        # without any review having happened.
        return Severity.medium

    # ------------------------------------------------------------------
    # Public API
    # ------------------------------------------------------------------

    async def detect(
        self, content: str | bytes, content_type: str = "text/plain"
    ) -> list[DetectionResult]:
        """Detect PII in *content* and return a list of :class:`DetectionResult` objects."""
        if isinstance(content, bytes):
            return []
        # Presidio + spaCy NER are CPU-bound synchronous operations.  Running them
        # directly in the async coroutine blocks the event loop for the duration of
        # each page (seconds on CPU-limited pods), making the job appear frozen.
        # Offloading to a thread keeps the loop alive and allows I/O to proceed.
        return await asyncio.to_thread(self._detect_sync, content)

    def _spacy_char_limit(self) -> int:
        """Largest text spaCy will accept in a single call, honouring max_length."""
        return _unwrap_int(getattr(self._cfg, "max_length", None)) or self._SPACY_DEFAULT_MAX_LENGTH

    def _iter_chunks(self, text: str) -> Iterator[tuple[str, int]]:
        """Yield (chunk, offset) pairs, one chunk resident at a time.

        With chunk_size configured the text is split on that fixed window. With
        chunk_size null the text is passed through whole -- unless it exceeds
        the spaCy ceiling, in which case it is auto-chunked instead of raising
        E088 and losing every finding on the page.
        """
        chunk_size = _unwrap_int(getattr(self._cfg, "chunk_size", None))
        if chunk_size:
            overlap = _unwrap_int(getattr(self._cfg, "chunk_overlap", None)) or 0
            step = max(1, chunk_size - overlap)
            for start in range(0, len(text), step):
                yield (text[start : start + chunk_size], start)
            return

        if len(text) <= self._spacy_char_limit():
            yield (text, 0)
            return

        yield from self._auto_chunks(text)

    def _auto_chunks(self, text: str) -> Iterator[tuple[str, int]]:
        """Split an oversized page into spaCy-sized windows on whitespace boundaries."""
        window = min(self._AUTO_CHUNK_CHARS, self._spacy_char_limit())
        overlap = min(self._AUTO_CHUNK_OVERLAP, window // 4)
        total = len(text)
        logger.info(
            "Page of %d chars exceeds the spaCy limit (%d); auto-chunking at %d chars "
            "(set chunk_size to control this explicitly)",
            total,
            self._spacy_char_limit(),
            window,
        )

        start = 0
        while start < total:
            end = min(start + window, total)
            if end < total:
                # Prefer a line/word boundary inside the trailing overlap zone so
                # entities are not cut in half; the overlap re-covers the seam.
                split = text.rfind("\n", end - overlap, end)
                if split == -1:
                    split = text.rfind(" ", end - overlap, end)
                if split > start:
                    end = split + 1
            yield (text[start:end], start)
            if end >= total:
                return
            start = max(start + 1, end - overlap)

    def _chunk_text(self, text: str) -> list[tuple[str, int]]:
        """Materialized :meth:`_iter_chunks` (kept for callers that need a list)."""
        return list(self._iter_chunks(text))

    def _detect_sync(self, content: str) -> list[DetectionResult]:
        tabular_results = self._detect_tabular_content(content)
        if tabular_results is not None:
            if self._cfg.max_findings and len(tabular_results) > self._cfg.max_findings:
                return tabular_results[: self._cfg.max_findings]
            return tabular_results

        enabled = self._enabled_entities()
        entities = sorted(enabled) if enabled else None
        threshold = self._cfg.confidence_threshold or 0.7
        results: list[DetectionResult] = []
        seen: set[tuple[str, int, int]] = set()
        # Precomputed once: content[:start].count("\n") per finding is O(n) each
        # and copies the prefix, which is quadratic on multi-megabyte pages.
        newline_offsets = [m.start() for m in re.finditer("\n", content)]

        for chunk, offset in self._iter_chunks(content):
            for result in self._analyze_content(chunk, entities=entities):
                if not self._is_entity_enabled(result.entity_type):
                    continue

                abs_start = result.start + offset
                abs_end = result.end + offset
                dedup_key = (result.entity_type, abs_start, abs_end)
                if dedup_key in seen:
                    continue
                seen.add(dedup_key)

                line_number = bisect.bisect_left(newline_offsets, abs_start) + 1
                matched_content = content[abs_start:abs_end]

                detection = self._build_detection_result(
                    matched_content=matched_content,
                    entity_type=result.entity_type,
                    confidence=result.score,
                    recognition_metadata=result.recognition_metadata,
                    line_number=line_number,
                    start=abs_start,
                    end=abs_end,
                )
                if detection.confidence >= threshold:
                    results.append(detection)

        if self._cfg.max_findings and len(results) > self._cfg.max_findings:
            results = results[: self._cfg.max_findings]

        return results

    def get_supported_content_types(self) -> list[str]:
        return ["text/plain", "text/html", "application/json", "text/xml"]
