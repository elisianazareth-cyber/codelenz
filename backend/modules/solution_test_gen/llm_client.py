"""LLM client for Module 3 using the shared .env configuration and httpx."""

from __future__ import annotations

import json
import logging
import os
import random
import re
import time
from dataclasses import dataclass
from pathlib import Path
from typing import Callable, TypeVar

import httpx
from dotenv import find_dotenv, load_dotenv
from pydantic import ValidationError

logger = logging.getLogger(__name__)

T = TypeVar("T")

DEFAULT_LLM_BASE_URL = "https://api.openai.com/v1"
DEFAULT_MODELS: dict[str, str] = {
    "openai": "gpt-4o-mini",
    "gemini": "gemini-3.5-flash-lite",
    "anthropic": "claude-3-5-sonnet-latest",
}
DEFAULT_LLM_TIMEOUT = 30.0
DEFAULT_MAX_TOKENS = 8192
MAX_ATTEMPTS = 3
BACKOFF_BASE_SEC = 0.25
BACKOFF_JITTER_MAX_SEC = 0.15

_OUTER_JSON_FENCE_RE = re.compile(
    r"^\s*```(?:json)?\s*\n?(.*?)\n?\s*```\s*$",
    re.DOTALL | re.IGNORECASE,
)


class LLMClientError(RuntimeError):
    """Base error raised by the solution/test generator LLM client."""


class RetryableLLMError(LLMClientError):
    """Transient HTTP or malformed-output error eligible for retry."""


@dataclass(frozen=True)
class LLMSettings:
    """Resolved LLM configuration loaded from .env."""

    provider: str
    api_key: str | None
    base_url: str
    model: str
    timeout: float


def get_llm_timeout() -> float:
    """Return the configured per-request timeout in seconds from LLM_TIMEOUT."""
    raw = os.getenv("LLM_TIMEOUT", "").strip()
    if not raw:
        return DEFAULT_LLM_TIMEOUT
    try:
        parsed = float(raw)
        return parsed if parsed > 0 else DEFAULT_LLM_TIMEOUT
    except ValueError:
        logger.warning("Invalid LLM_TIMEOUT value %r; using %.1fs", raw, DEFAULT_LLM_TIMEOUT)
        return DEFAULT_LLM_TIMEOUT


def load_llm_settings(env_path: str | Path | None = None) -> LLMSettings:
    """Load LLM settings from .env matching CodeLenz conventions."""
    if env_path is not None:
        load_dotenv(dotenv_path=Path(env_path), override=False)
    else:
        cwd_env = find_dotenv(usecwd=True)
        if cwd_env:
            load_dotenv(dotenv_path=cwd_env, override=False)
        else:
            load_dotenv(override=False)

    explicit_provider = os.getenv("LLM_PROVIDER", "").strip().lower()
    llm_key = os.getenv("LLM_API_KEY", "").strip()
    openai_key = os.getenv("OPENAI_API_KEY", "").strip()
    gemini_key = (os.getenv("GEMINI_API_KEY") or os.getenv("GOOGLE_API_KEY") or "").strip()
    anthropic_key = os.getenv("ANTHROPIC_API_KEY", "").strip()

    if explicit_provider in {"gemini", "google"}:
        provider = "gemini"
        api_key = llm_key or gemini_key or None
    elif explicit_provider in {"anthropic", "claude"}:
        provider = "anthropic"
        api_key = llm_key or anthropic_key or None
    elif explicit_provider == "openai":
        provider = "openai"
        api_key = llm_key or openai_key or None
    elif llm_key:
        provider = "openai"
        api_key = llm_key
    elif openai_key:
        provider = "openai"
        api_key = openai_key
    elif gemini_key:
        provider = "gemini"
        api_key = gemini_key
    elif anthropic_key:
        provider = "anthropic"
        api_key = anthropic_key
    else:
        provider = "openai"
        api_key = None

    base_url = (os.getenv("LLM_BASE_URL", "").strip() or DEFAULT_LLM_BASE_URL).rstrip("/")
    model = os.getenv("LLM_MODEL", "").strip() or DEFAULT_MODELS[provider]
    timeout = get_llm_timeout()

    return LLMSettings(
        provider=provider,
        api_key=api_key,
        base_url=base_url,
        model=model,
        timeout=timeout,
    )


def _strip_outer_json_fence(raw_text: str) -> str:
    text = raw_text.strip()
    match = _OUTER_JSON_FENCE_RE.match(text)
    if match:
        return match.group(1).strip()
    return text


def _parse_json_object(raw_text: str) -> dict:
    cleaned = _strip_outer_json_fence(raw_text)
    if not cleaned:
        raise ValueError("LLM returned an empty response.")
    try:
        parsed = json.loads(cleaned)
    except json.JSONDecodeError:
        start = cleaned.find("{")
        end = cleaned.rfind("}")
        if start == -1 or end == -1 or end <= start:
            raise
        parsed = json.loads(cleaned[start : end + 1])
    if not isinstance(parsed, dict):
        raise ValueError(f"Expected a JSON object, got {type(parsed).__name__}.")
    return parsed


def _raise_for_http_status(resp: httpx.Response) -> None:
    if resp.status_code == 429:
        raise RetryableLLMError("LLM API rate limit exceeded (HTTP 429).")
    if resp.status_code >= 500:
        raise RetryableLLMError(f"LLM API server error (HTTP {resp.status_code}).")
    if resp.status_code >= 400:
        raise LLMClientError(f"LLM API returned HTTP {resp.status_code}.")


def _call_llm(system_prompt: str, user_prompt: str, settings: LLMSettings) -> str:
    """Call the configured LLM endpoint and return raw text content."""
    if not settings.api_key:
        raise LLMClientError("LLM_API_KEY is not configured.")

    try:
        with httpx.Client(timeout=settings.timeout) as client:
            if settings.provider == "gemini":
                base = (
                    os.getenv("LLM_BASE_URL", "").strip()
                    or "https://generativelanguage.googleapis.com/v1beta"
                ).rstrip("/")
                resp = client.post(
                    f"{base}/models/{settings.model}:generateContent",
                    headers={"x-goog-api-key": settings.api_key},
                    json={
                        "systemInstruction": {"parts": [{"text": system_prompt}]},
                        "contents": [{"role": "user", "parts": [{"text": user_prompt}]}],
                        "generationConfig": {
                            "temperature": 0.2,
                            "responseMimeType": "application/json",
                        },
                    },
                )
            elif settings.provider == "anthropic":
                base = (
                    os.getenv("LLM_BASE_URL", "").strip()
                    or "https://api.anthropic.com/v1"
                ).rstrip("/")
                resp = client.post(
                    f"{base}/messages",
                    headers={
                        "x-api-key": settings.api_key,
                        "anthropic-version": "2023-06-01",
                    },
                    json={
                        "model": settings.model,
                        "max_tokens": DEFAULT_MAX_TOKENS,
                        "temperature": 0.2,
                        "system": system_prompt,
                        "messages": [{"role": "user", "content": user_prompt}],
                    },
                )
            else:
                resp = client.post(
                    f"{settings.base_url}/chat/completions",
                    headers={"Authorization": f"Bearer {settings.api_key}"},
                    json={
                        "model": settings.model,
                        "messages": [
                            {"role": "system", "content": system_prompt},
                            {"role": "user", "content": user_prompt},
                        ],
                        "temperature": 0.2,
                        "max_tokens": DEFAULT_MAX_TOKENS,
                        "response_format": {"type": "json_object"},
                    },
                )
    except httpx.TimeoutException as exc:
        raise RetryableLLMError(f"LLM request timed out after {settings.timeout}s.") from exc
    except httpx.HTTPError as exc:
        raise RetryableLLMError(f"LLM HTTP transport error: {exc}") from exc

    _raise_for_http_status(resp)

    try:
        payload = resp.json()
        if settings.provider == "gemini":
            parts = payload.get("candidates", [{}])[0].get("content", {}).get("parts", [])
            content = "".join(p.get("text", "") for p in parts if isinstance(p, dict))
        elif settings.provider == "anthropic":
            blocks = payload.get("content", [])
            content = "".join(
                b.get("text", "")
                for b in blocks
                if isinstance(b, dict) and b.get("type") == "text"
            )
        else:
            content = (
                payload.get("choices", [{}])[0]
                .get("message", {})
                .get("content", "")
            )
    except (ValueError, AttributeError, IndexError, TypeError) as exc:
        raise RetryableLLMError("LLM API returned an unexpected JSON payload.") from exc

    if not isinstance(content, str) or not content.strip():
        raise RetryableLLMError("LLM API returned empty message content.")

    return content.strip()


def _backoff_sleep(attempt_index: int) -> None:
    delay = BACKOFF_BASE_SEC * (2**attempt_index) + random.uniform(
        0.0, BACKOFF_JITTER_MAX_SEC
    )
    time.sleep(delay)


def request_validated_payload(
    system_prompt: str,
    user_prompt: str,
    validator: Callable[[dict], T],
    settings: LLMSettings | None = None,
) -> T:
    """Call the LLM with retry on transient errors or malformed/invalid JSON output."""
    resolved = settings or load_llm_settings()
    if not resolved.api_key:
        raise LLMClientError("No LLM API key configured in .env.")

    current_prompt = user_prompt
    last_error: Exception | None = None

    for attempt in range(MAX_ATTEMPTS):
        should_retry = False
        try:
            raw_response = _call_llm(system_prompt, current_prompt, resolved)
            parsed = _parse_json_object(raw_response)
            return validator(parsed)
        except (json.JSONDecodeError, ValidationError, ValueError) as exc:
            last_error = exc
            logger.warning(
                "Malformed LLM output on attempt %d/%d: %s",
                attempt + 1,
                MAX_ATTEMPTS,
                exc,
            )
            current_prompt = (
                f"{user_prompt}\n\n"
                f"CORRECTION (attempt {attempt + 1} failed validation): {exc}\n"
                "Return ONLY a single valid JSON object matching the schema. "
                "Every file path must be relative, and file contents MUST NOT contain markdown code fences (```)."
            )
            should_retry = True
        except RetryableLLMError as exc:
            last_error = exc
            logger.warning(
                "Retryable LLM error on attempt %d/%d: %s",
                attempt + 1,
                MAX_ATTEMPTS,
                exc,
            )
            should_retry = True
        except LLMClientError:
            raise

        if should_retry and attempt < MAX_ATTEMPTS - 1:
            _backoff_sleep(attempt)

    raise LLMClientError(
        f"Failed to obtain valid structured output after {MAX_ATTEMPTS} attempts: {last_error}"
    )

