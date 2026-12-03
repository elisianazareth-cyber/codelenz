"""OpenAI-compatible LLM client for the Task Generator module."""

from __future__ import annotations

import logging
import os

import httpx

logger = logging.getLogger(__name__)

DEFAULT_LLM_BASE_URL = "https://api.openai.com/v1"
DEFAULT_LLM_MODEL = "gpt-4o-mini"
DEFAULT_LLM_TIMEOUT = 30.0
DEFAULT_MAX_TOKENS = 8192


class LLMClientError(RuntimeError):
    """Base error raised by the task generator LLM client."""


class RetryableLLMError(LLMClientError):
    """Error indicating a transient LLM API failure eligible for retry."""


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


def _call_llm(prompt: str, timeout: float) -> str:
    """Call an OpenAI-compatible /chat/completions endpoint and return message content."""
    api_key = os.getenv("LLM_API_KEY", "").strip()
    if not api_key:
        raise LLMClientError("LLM_API_KEY is not configured.")

    base_url = (os.getenv("LLM_BASE_URL", "").strip() or DEFAULT_LLM_BASE_URL).rstrip("/")
    model = os.getenv("LLM_MODEL", "").strip() or DEFAULT_LLM_MODEL

    try:
        with httpx.Client(timeout=timeout) as client:
            resp = client.post(
                f"{base_url}/chat/completions",
                headers={"Authorization": f"Bearer {api_key}"},
                json={
                    "model": model,
                    "messages": [{"role": "user", "content": prompt}],
                    "temperature": 0.3,
                    "max_tokens": DEFAULT_MAX_TOKENS,
                },
            )
    except httpx.TimeoutException as exc:
        raise RetryableLLMError(f"LLM request timed out after {timeout}s.") from exc
    except httpx.HTTPError as exc:
        raise RetryableLLMError(f"LLM HTTP transport error: {exc}") from exc

    if resp.status_code == 429:
        raise RetryableLLMError("LLM API rate limit exceeded (HTTP 429).")
    if resp.status_code >= 500:
        raise RetryableLLMError(f"LLM API server error (HTTP {resp.status_code}).")
    if resp.status_code >= 400:
        raise LLMClientError(f"LLM API returned HTTP {resp.status_code}.")

    try:
        payload = resp.json()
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
