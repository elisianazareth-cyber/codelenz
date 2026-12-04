import React, { useState } from 'react';
import { Check, Copy, FileCode2 } from 'lucide-react';

interface CodeBlockProps {
  filename: string;
  language?: string;
  code: string;
}

const KEYWORDS = new Set([
  'import',
  'from',
  'export',
  'def',
  'class',
  'async',
  'await',
  'return',
  'if',
  'elif',
  'else',
  'for',
  'while',
  'with',
  'as',
  'try',
  'except',
  'raise',
  'pass',
  'const',
  'let',
  'function',
  'interface',
  'type',
  'public',
  'readonly',
  'new',
  'throw',
  'continue',
  'assert',
  'True',
  'False',
  'None',
  'true',
  'false',
  'null',
  'undefined',
]);

function highlightLine(line: string): React.ReactNode {
  // Highlight full-line or trailing comments cleanly
  const trimmed = line.trimStart();
  if (trimmed.startsWith('#') || trimmed.startsWith('//')) {
    return (
      <span className="italic" style={{ color: 'var(--cl-code-comment)' }}>
        {line}
      </span>
    );
  }

  const tokenRegex = /('[^']*'|"[^"]*"|`[^`]*`|\b[A-Za-z_][A-Za-z0-9_]*\b|\b\d+(?:\.\d+)?\b)/g;
  const parts: React.ReactNode[] = [];
  let lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = tokenRegex.exec(line)) !== null) {
    if (match.index > lastIndex) {
      parts.push(line.slice(lastIndex, match.index));
    }
    const token = match[0];
    if (token.startsWith("'") || token.startsWith('"') || token.startsWith('`')) {
      parts.push(
        <span key={match.index} style={{ color: 'var(--cl-code-string)' }}>
          {token}
        </span>
      );
    } else if (/^\d/.test(token)) {
      parts.push(
        <span key={match.index} style={{ color: 'var(--cl-code-number)' }}>
          {token}
        </span>
      );
    } else if (KEYWORDS.has(token)) {
      parts.push(
        <span key={match.index} className="font-semibold" style={{ color: 'var(--cl-code-keyword)' }}>
          {token}
        </span>
      );
    } else {
      parts.push(token);
    }
    lastIndex = match.index + token.length;
  }

  if (lastIndex < line.length) {
    parts.push(line.slice(lastIndex));
  }
  return parts.length > 0 ? parts : ' ';
}

export const CodeBlock: React.FC<CodeBlockProps> = ({ filename, language, code }) => {
  const [copied, setCopied] = useState(false);
  const lines = code.replace(/\n$/, '').split('\n');

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      // Ignore clipboard failures in restricted browsers
    }
  };

  return (
    <div
      className="overflow-hidden rounded-xl border shadow-lg transition-colors"
      style={{
        borderColor: 'var(--cl-border)',
        backgroundColor: 'var(--cl-code-bg)',
      }}
    >
      <div
        className="flex items-center justify-between border-b px-4 py-2.5"
        style={{
          borderColor: 'var(--cl-border)',
          backgroundColor: 'var(--cl-code-header)',
        }}
      >
        <div className="flex items-center gap-2 font-mono text-xs text-[var(--cl-text)]">
          <FileCode2 className="h-4 w-4 text-[var(--cl-accent-pink)]" />
          <span>{filename}</span>
          {language && (
            <span className="rounded border border-[var(--cl-border)] bg-[var(--cl-surface-soft)] px-2 py-0.5 text-[10px] uppercase text-[var(--cl-accent)]">
              {language}
            </span>
          )}
        </div>
        <button
          type="button"
          onClick={handleCopy}
          className="inline-flex items-center gap-1 rounded-md border border-[var(--cl-border)] bg-[var(--cl-surface-soft)] px-2.5 py-1 font-mono text-[11px] text-[var(--cl-text-secondary)] transition hover:border-[var(--cl-border-strong)] hover:text-[var(--cl-text)]"
        >
          {copied ? <Check className="h-3.5 w-3.5 text-[var(--cl-accent-pink)]" /> : <Copy className="h-3.5 w-3.5" />}
          <span>{copied ? 'Copied' : 'Copy'}</span>
        </button>
      </div>

      <div className="overflow-x-auto p-4 font-mono text-xs leading-6">
        <table className="w-full border-collapse">
          <tbody>
            {lines.map((line, idx) => (
              <tr
                key={idx}
                className="transition-colors hover:bg-[var(--cl-code-row-hover)]"
              >
                <td
                  className="w-10 select-none pr-4 text-right"
                  style={{ color: 'var(--cl-code-comment)' }}
                >
                  {idx + 1}
                </td>
                <td
                  className="whitespace-pre"
                  style={{ color: 'var(--cl-code-text)' }}
                >
                  {highlightLine(line)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
};
