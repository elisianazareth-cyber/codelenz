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
    return <span className="text-[#e6e8ff]/45 italic">{line}</span>;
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
        <span key={match.index} className="text-amber-300">
          {token}
        </span>
      );
    } else if (/^\d/.test(token)) {
      parts.push(
        <span key={match.index} className="text-sky-300">
          {token}
        </span>
      );
    } else if (KEYWORDS.has(token)) {
      parts.push(
        <span key={match.index} className="font-medium text-[#00ff9c]">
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
    <div className="overflow-hidden rounded-xl border border-[#1f1a6b] bg-[#0a013e]">
      <div className="flex items-center justify-between border-b border-[#1f1a6b] bg-[#120a52] px-4 py-2.5">
        <div className="flex items-center gap-2 font-mono text-xs text-[#e6e8ff]">
          <FileCode2 className="h-4 w-4 text-[#00ff9c]" />
          <span>{filename}</span>
          {language && (
            <span className="rounded border border-[#1f1a6b] bg-[#0a013e] px-2 py-0.5 text-[10px] uppercase text-[#00ff9c]/85">
              {language}
            </span>
          )}
        </div>
        <button
          type="button"
          onClick={handleCopy}
          className="inline-flex items-center gap-1 rounded-md border border-[#1f1a6b] bg-[#0a013e] px-2.5 py-1 font-mono text-[11px] text-[#e6e8ff]/80 transition hover:border-[#00ff9c]/60 hover:text-[#00ff9c]"
        >
          {copied ? <Check className="h-3.5 w-3.5 text-[#00ff9c]" /> : <Copy className="h-3.5 w-3.5" />}
          <span>{copied ? 'Copied' : 'Copy'}</span>
        </button>
      </div>

      <div className="overflow-x-auto p-4 font-mono text-xs leading-6">
        <table className="w-full border-collapse">
          <tbody>
            {lines.map((line, idx) => (
              <tr key={idx} className="hover:bg-[#120a52]/60">
                <td className="w-10 select-none pr-4 text-right text-[#e6e8ff]/35">{idx + 1}</td>
                <td className="whitespace-pre text-[#e6e8ff]">{highlightLine(line)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
};
