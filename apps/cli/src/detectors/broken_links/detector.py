"""Broken links detector for URL reachability and empty responses."""

from __future__ import annotations

import asyncio
import ipaddress
import logging
import socket
from collections.abc import Iterable
from dataclasses import dataclass
from urllib.parse import urljoin, urlsplit

import requests

from ...models.generated_detectors import BrokenLinksDetectorConfig, DetectorConfig, Severity
from ...models.generated_single_asset_scan_results import DetectionResult, DetectorType
from ...utils.hashing import normalize_http_url
from ..base import BaseDetector

logger = logging.getLogger(__name__)


@dataclass
class LinkScanResult:
    url: str
    line: int
    start: int
    end: int
    finding_type: str
    confidence: float
    metadata: dict[str, object]


class BrokenLinksDetector(BaseDetector):
    """
    Detector for broken links and empty link targets.

    Input content is expected to be newline-delimited URLs
    (one URL per line), passed with `application/x.asset-links`.
    """

    detector_type = "broken_links"
    detector_name = "broken_links"

    _REQUEST_TIMEOUT_SECONDS = 8
    _MAX_CONCURRENCY = 12
    _MAX_REDIRECTS = 5
    _USER_AGENT = "classifyre-broken-links-detector/1.0"

    @staticmethod
    def _is_blocked_ip(raw_ip: str) -> bool:
        try:
            addr = ipaddress.ip_address(raw_ip)
        except ValueError:
            return True
        if isinstance(addr, ipaddress.IPv6Address) and addr.ipv4_mapped is not None:
            addr = addr.ipv4_mapped
        return (
            addr.is_private
            or addr.is_loopback
            or addr.is_link_local
            or addr.is_multicast
            or addr.is_reserved
            or addr.is_unspecified
        )

    def _is_public_url(self, url: str) -> bool:
        """Refuse non-HTTP(S) schemes and hosts resolving to private/local/metadata IPs (SSRF guard)."""
        parts = urlsplit(url)
        if parts.scheme not in {"http", "https"} or not parts.hostname:
            return False
        if parts.username or parts.password:
            return False
        host = parts.hostname
        # Fast-path IP literals without touching DNS.
        try:
            ipaddress.ip_address(host)
            return not self._is_blocked_ip(host)
        except ValueError:
            pass
        if host.lower() in {"localhost", "localhost.localdomain"} or host.lower().endswith(
            ".internal"
        ):
            return False
        try:
            infos = socket.getaddrinfo(
                host,
                parts.port or (443 if parts.scheme == "https" else 80),
                type=socket.SOCK_STREAM,
            )
        except OSError:
            return True  # Let requests surface DNS/unreachable errors for non-local hostnames
        if not infos:
            return False
        for info in infos:
            ip = info[4][0]
            if self._is_blocked_ip(ip):
                logger.debug(
                    "Broken links detector blocked internal/private URL target %s (%s)", url, ip
                )
                return False
        return True

    def _request_checked(
        self,
        method: str,
        url: str,
        *,
        stream: bool = False,
    ) -> requests.Response | None:
        """Send an HTTP request following redirects manually with SSRF checks on every hop."""
        current = url
        for _ in range(self._MAX_REDIRECTS + 1):
            if not self._is_public_url(current):
                return None
            if method == "HEAD":
                response = self._session.head(
                    current,
                    allow_redirects=False,
                    timeout=self._REQUEST_TIMEOUT_SECONDS,
                )
            else:
                response = self._session.get(
                    current,
                    allow_redirects=False,
                    timeout=self._REQUEST_TIMEOUT_SECONDS,
                    stream=stream,
                )
            if 300 <= response.status_code < 400:
                location = response.headers.get("Location")
                response.close()
                if not location:
                    return response
                current = urljoin(current, location)
                continue
            return response
        raise requests.TooManyRedirects(f"Exceeded {self._MAX_REDIRECTS} redirects for {url}")

    def __init__(self, config: DetectorConfig | None = None) -> None:
        super().__init__(config)
        self._cfg: BrokenLinksDetectorConfig = (
            config if isinstance(config, BrokenLinksDetectorConfig) else BrokenLinksDetectorConfig()
        )
        self._session = requests.Session()
        self._session.headers.update({"User-Agent": self._USER_AGENT})

    async def detect(
        self, content: str | bytes, content_type: str = "application/x.asset-links"
    ) -> list[DetectionResult]:
        if isinstance(content, bytes):
            return []
        if content_type not in self.get_supported_content_types():
            return []

        links = self._extract_links(content)
        if not links:
            return []

        semaphore = asyncio.Semaphore(self._MAX_CONCURRENCY)

        async def check_link(url: str, line: int, start: int, end: int) -> LinkScanResult | None:
            async with semaphore:
                return await asyncio.to_thread(
                    self._scan_link,
                    url,
                    line,
                    start,
                    end,
                )

        tasks = [
            check_link(url=url, line=line, start=start, end=end) for url, line, start, end in links
        ]
        results = await asyncio.gather(*tasks, return_exceptions=True)

        findings: list[DetectionResult] = []
        for result in results:
            if isinstance(result, Exception):
                logger.debug("Broken links detector task failed: %s", result)
                continue
            if result is None:
                continue

            findings.append(
                DetectionResult(
                    detector_type=DetectorType.BROKEN_LINKS,
                    finding_type=result.finding_type,
                    category="link_integrity",
                    severity=Severity.low,
                    confidence=result.confidence,
                    matched_content=result.url,
                    location=None,
                    metadata=result.metadata,
                )
            )

        if self._cfg.max_findings and len(findings) > self._cfg.max_findings:
            findings = findings[: self._cfg.max_findings]

        return findings

    def get_supported_content_types(self) -> list[str]:
        return ["application/x.asset-links"]

    def _extract_links(self, content: str) -> list[tuple[str, int, int, int]]:
        links: list[tuple[str, int, int, int]] = []
        seen: set[str] = set()
        offset = 0
        for line_number, raw_line in enumerate(content.splitlines(), start=1):
            line = raw_line.strip()
            if not line:
                offset += len(raw_line) + 1
                continue

            normalized = normalize_http_url(line)
            if not normalized:
                offset += len(raw_line) + 1
                continue

            if normalized in seen:
                offset += len(raw_line) + 1
                continue

            seen.add(normalized)
            stripped_index = raw_line.find(line)
            start = offset + (stripped_index if stripped_index >= 0 else 0)
            end = start + len(line)
            links.append((normalized, line_number, start, end))
            offset += len(raw_line) + 1

        return links

    def _scan_link(
        self,
        url: str,
        line: int,
        start: int,
        end: int,
    ) -> LinkScanResult | None:
        head_response: requests.Response | None = None
        try:
            head_response = self._request_checked("HEAD", url)
            if head_response is None:
                return None
            status_code = head_response.status_code

            if status_code in {405, 501}:
                return self._scan_with_get(url, line, start, end, "head_not_supported")

            # Some servers block HEAD (403) but serve content via GET.
            if status_code == 403:
                return self._scan_with_get(url, line, start, end, "head_forbidden")

            if status_code >= 400:
                return LinkScanResult(
                    url=url,
                    line=line,
                    start=start,
                    end=end,
                    finding_type="unreachable",
                    confidence=0.95,
                    metadata={"status_code": status_code, "reason": "http_error"},
                )

            content_length = self._parse_content_length(head_response.headers)
            if content_length == 0:
                # Content-Length: 0 on HEAD can be misleading (e.g., YouTube, TikTok).
                # Fall back to GET to verify the page truly has no content.
                return self._scan_with_get(url, line, start, end, "empty_head_content_length")

            if content_length is None:
                return self._scan_with_get(url, line, start, end, "missing_content_length")

            return None
        except requests.RequestException as exc:
            return LinkScanResult(
                url=url,
                line=line,
                start=start,
                end=end,
                finding_type="unreachable",
                confidence=0.95,
                metadata={"reason": "request_exception", "error": str(exc)},
            )
        finally:
            if head_response is not None:
                head_response.close()

    def _scan_with_get(
        self,
        url: str,
        line: int,
        start: int,
        end: int,
        reason: str,
    ) -> LinkScanResult | None:
        get_response: requests.Response | None = None
        try:
            get_response = self._request_checked("GET", url, stream=True)
            if get_response is None:
                return None
            status_code = get_response.status_code
            if status_code >= 400:
                return LinkScanResult(
                    url=url,
                    line=line,
                    start=start,
                    end=end,
                    finding_type="unreachable",
                    confidence=0.95,
                    metadata={"status_code": status_code, "reason": reason},
                )

            content_length = self._parse_content_length(get_response.headers)
            if content_length == 0:
                return LinkScanResult(
                    url=url,
                    line=line,
                    start=start,
                    end=end,
                    finding_type="empty_content",
                    confidence=0.9,
                    metadata={"status_code": status_code, "reason": reason},
                )

            has_payload = self._response_has_payload(get_response.iter_content(chunk_size=1))
            if not has_payload:
                return LinkScanResult(
                    url=url,
                    line=line,
                    start=start,
                    end=end,
                    finding_type="empty_content",
                    confidence=0.9,
                    metadata={"status_code": status_code, "reason": "empty_body"},
                )
            return None
        except requests.RequestException as exc:
            return LinkScanResult(
                url=url,
                line=line,
                start=start,
                end=end,
                finding_type="unreachable",
                confidence=0.95,
                metadata={"reason": reason, "error": str(exc)},
            )
        finally:
            if get_response is not None:
                get_response.close()

    def _parse_content_length(self, headers: dict[str, object]) -> int | None:
        raw_length = headers.get("Content-Length")
        if raw_length is None:
            return None
        try:
            return int(str(raw_length))
        except (TypeError, ValueError):
            return None

    def _response_has_payload(self, chunks: Iterable[bytes]) -> bool:
        for chunk in chunks:
            if chunk:
                return True
        return False
