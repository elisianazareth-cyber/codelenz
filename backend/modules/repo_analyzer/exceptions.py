"""Typed exceptions for the Repository Analyzer module."""

from __future__ import annotations


class RepoAnalyzerError(RuntimeError):
    """Base error raised by the repository analyzer."""


class InvalidRepoURLError(RepoAnalyzerError, ValueError):
    """Raised when the provided repository URL is malformed or unsupported."""


class PrivateOrMissingRepoError(RepoAnalyzerError):
    """Raised when a repository does not exist or requires authentication."""


class RateLimitExceededError(RepoAnalyzerError):
    """Raised when GitHub API rate limits prevent inspecting the repository."""


class RepoTooLargeError(RepoAnalyzerError):
    """Raised when a repository exceeds configured size or file-count limits."""
