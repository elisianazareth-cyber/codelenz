import React from 'react';

export interface ColorTier {
  label: string;
  barGradient: string;
  borderGradient: string;
  glowShadow: string;
  textClass: string;
  dotColor: string;
}

/**
 * Maps a language's LOC percentage to vibrant graph & accent tiers aligned with
 * the Cold Blue / Laguna / Dark Knight theme and segmented chart palette.
 */
export function getLanguageTier(percent: number): ColorTier {
  if (percent >= 50) {
    return {
      label: 'Dominant (50%+)',
      barGradient: 'linear-gradient(90deg, #35ACBE 0%, #7DE2DF 100%)',
      borderGradient: 'linear-gradient(135deg, #7DE2DF 0%, #35ACBE 55%, #1A1D2E 100%)',
      glowShadow: '0 0 20px rgba(125, 226, 223, 0.45)',
      textClass: 'text-[#187D8F] dark:text-[#7DE2DF]',
      dotColor: '#7DE2DF',
    };
  }
  if (percent >= 20) {
    return {
      label: 'Primary (20–49%)',
      barGradient: 'linear-gradient(90deg, #F59E0B 0%, #FACC15 100%)',
      borderGradient: 'linear-gradient(135deg, #FACC15 0%, #FB923C 55%, #F59E0B 100%)',
      glowShadow: '0 0 20px rgba(250, 204, 21, 0.42)',
      textClass: 'text-amber-700 dark:text-amber-300',
      dotColor: '#FACC15',
    };
  }
  if (percent >= 5) {
    return {
      label: 'Secondary (5–19%)',
      barGradient: 'linear-gradient(90deg, #FB923C 0%, #F43F5E 100%)',
      borderGradient: 'linear-gradient(135deg, #FB923C 0%, #F43F5E 55%, #EC4899 100%)',
      glowShadow: '0 0 18px rgba(251, 146, 60, 0.42)',
      textClass: 'text-orange-700 dark:text-orange-300',
      dotColor: '#FB923C',
    };
  }
  return {
    label: 'Lowest (<5%)',
    barGradient: 'linear-gradient(90deg, #EC4899 0%, #A855F7 100%)',
    borderGradient: 'linear-gradient(135deg, #EC4899 0%, #A855F7 55%, #7C3AED 100%)',
    glowShadow: '0 0 18px rgba(236, 72, 153, 0.42)',
    textClass: 'text-pink-700 dark:text-pink-300',
    dotColor: '#EC4899',
  };
}

export const CATEGORY_TIERS: Record<string, ColorTier> = {
  Backend: {
    label: 'Backend',
    barGradient: 'linear-gradient(90deg, #35ACBE 0%, #7DE2DF 100%)',
    borderGradient: 'linear-gradient(135deg, #7DE2DF 0%, #35ACBE 100%)',
    glowShadow: '0 0 18px rgba(125, 226, 223, 0.42)',
    textClass: 'text-[#187D8F] dark:text-[#7DE2DF]',
    dotColor: '#7DE2DF',
  },
  Frontend: {
    label: 'Frontend',
    barGradient: 'linear-gradient(90deg, #F59E0B 0%, #FACC15 100%)',
    borderGradient: 'linear-gradient(135deg, #FACC15 0%, #FB923C 100%)',
    glowShadow: '0 0 18px rgba(250, 204, 21, 0.38)',
    textClass: 'text-amber-700 dark:text-amber-300',
    dotColor: '#FACC15',
  },
  Testing: {
    label: 'Testing',
    barGradient: 'linear-gradient(90deg, #EC4899 0%, #A855F7 100%)',
    borderGradient: 'linear-gradient(135deg, #EC4899 0%, #A855F7 100%)',
    glowShadow: '0 0 18px rgba(236, 72, 153, 0.40)',
    textClass: 'text-pink-700 dark:text-pink-300',
    dotColor: '#EC4899',
  },
  Database: {
    label: 'Database',
    barGradient: 'linear-gradient(90deg, #FB923C 0%, #F43F5E 100%)',
    borderGradient: 'linear-gradient(135deg, #FB923C 0%, #F43F5E 100%)',
    glowShadow: '0 0 18px rgba(244, 63, 94, 0.38)',
    textClass: 'text-rose-700 dark:text-rose-300',
    dotColor: '#F43F5E',
  },
  Tooling: {
    label: 'Tooling',
    barGradient: 'linear-gradient(90deg, #1A1D2E 0%, #35ACBE 100%)',
    borderGradient: 'linear-gradient(135deg, #35ACBE 0%, #7DE2DF 100%)',
    glowShadow: '0 0 16px rgba(53, 172, 190, 0.36)',
    textClass: 'text-[#1A1D2E] dark:text-[#7DE2DF]',
    dotColor: '#35ACBE',
  },
};

export const LANGUAGE_CATALOG = [
  'Python',
  'TypeScript',
  'JavaScript',
  'CSS',
  'HTML',
  'Dockerfile',
  'Go',
  'Rust',
  'Java',
  'Shell',
  'SQL',
  'C++',
];

export const FRAMEWORK_CATALOG: Array<{ name: string; category: string }> = [
  { name: 'FastAPI', category: 'Backend' },
  { name: 'Django', category: 'Backend' },
  { name: 'Flask', category: 'Backend' },
  { name: 'Pydantic', category: 'Backend' },
  { name: 'Express', category: 'Backend' },
  { name: 'Spring Boot', category: 'Backend' },
  { name: 'React', category: 'Frontend' },
  { name: 'Vite', category: 'Frontend' },
  { name: 'Tailwind CSS', category: 'Frontend' },
  { name: 'Next.js', category: 'Frontend' },
  { name: 'Vue', category: 'Frontend' },
  { name: 'pytest', category: 'Testing' },
  { name: 'Vitest', category: 'Testing' },
  { name: 'Jest', category: 'Testing' },
  { name: 'SQLAlchemy', category: 'Database' },
  { name: 'PostgreSQL', category: 'Database' },
  { name: 'MongoDB', category: 'Database' },
  { name: 'Redis', category: 'Database' },
  { name: 'Prisma', category: 'Database' },
];

export const DEPENDENCY_CATALOG: Array<{ name: string; category: string }> = [
  { name: 'fastapi', category: 'Backend' },
  { name: 'pydantic', category: 'Backend' },
  { name: 'uvicorn', category: 'Backend' },
  { name: 'django', category: 'Backend' },
  { name: 'flask', category: 'Backend' },
  { name: 'httpx', category: 'Tooling' },
  { name: 'python-dotenv', category: 'Tooling' },
  { name: 'react', category: 'Frontend' },
  { name: 'react-dom', category: 'Frontend' },
  { name: 'tailwindcss', category: 'Frontend' },
  { name: 'vite', category: 'Frontend' },
  { name: 'typescript', category: 'Frontend' },
  { name: 'lucide-react', category: 'Frontend' },
  { name: 'pytest', category: 'Testing' },
  { name: 'vitest', category: 'Testing' },
  { name: 'sqlalchemy', category: 'Database' },
  { name: 'psycopg2-binary', category: 'Database' },
  { name: 'redis', category: 'Database' },
];

export function normalizeDepName(raw: string): string {
  const trimmed = raw.trim();
  if (trimmed.startsWith('@')) {
    const secondAt = trimmed.indexOf('@', 1);
    return (secondAt > 0 ? trimmed.slice(0, secondAt) : trimmed).toLowerCase();
  }
  return trimmed.split(/[<>=!~;\s@[]/)[0].toLowerCase();
}

export const TechGlyph: React.FC<{ name: string; className?: string }> = ({
  name,
  className = 'h-6 w-6',
}) => {
  const key = name.trim().toLowerCase();

  switch (key) {
    case 'python':
      return (
        <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
          <path
            d="M11.9 2.5C7.6 2.5 8 4.4 8 4.4v2.1h4.1v.7H6.2S3.5 6.9 3.5 11.2c0 4.3 2.4 4.1 2.4 4.1h1.4v-2s-.1-2.4 2.4-2.4h4.1s2.3 0 2.3-2.2V4.8s.3-2.3-4.2-2.3ZM9.8 3.9a.75.75 0 1 1 0 1.5.75.75 0 0 1 0-1.5Z"
            fill="#60a5fa"
          />
          <path
            d="M12.1 21.5c4.3 0 3.9-1.9 3.9-1.9v-2.1h-4.1v-.7h5.9s2.7.3 2.7-4c0-4.3-2.4-4.1-2.4-4.1h-1.4v2s.1 2.4-2.4 2.4h-4.1s-2.3 0-2.3 2.2v3.9s-.3 2.3 4.2 2.3Zm2.1-1.4a.75.75 0 1 1 0-1.5.75.75 0 0 1 0 1.5Z"
            fill="#facc15"
          />
        </svg>
      );

    case 'typescript':
      return (
        <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
          <rect x="2.5" y="2.5" width="19" height="19" rx="4" fill="#3178c6" />
          <text
            x="12"
            y="16.2"
            textAnchor="middle"
            fill="#ffffff"
            fontSize="9.5"
            fontWeight="700"
            fontFamily="JetBrains Mono, monospace"
          >
            TS
          </text>
        </svg>
      );

    case 'javascript':
      return (
        <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
          <rect x="2.5" y="2.5" width="19" height="19" rx="4" fill="#f7df1e" />
          <text
            x="12"
            y="16.2"
            textAnchor="middle"
            fill="#1A1D2E"
            fontSize="9.5"
            fontWeight="800"
            fontFamily="JetBrains Mono, monospace"
          >
            JS
          </text>
        </svg>
      );

    case 'react':
    case 'react-dom':
      return (
        <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
          <circle cx="12" cy="12" r="2.1" fill="#61dafb" />
          <ellipse cx="12" cy="12" rx="9.5" ry="3.8" stroke="#61dafb" strokeWidth="1.5" />
          <ellipse
            cx="12"
            cy="12"
            rx="9.5"
            ry="3.8"
            transform="rotate(60 12 12)"
            stroke="#61dafb"
            strokeWidth="1.5"
          />
          <ellipse
            cx="12"
            cy="12"
            rx="9.5"
            ry="3.8"
            transform="rotate(120 12 12)"
            stroke="#61dafb"
            strokeWidth="1.5"
          />
        </svg>
      );

    case 'tailwind css':
    case 'tailwindcss':
      return (
        <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
          <path
            d="M12 6c-2.6 0-4.2 1.3-4.9 3.9 1-1.3 2.1-1.8 3.4-1.5.7.2 1.3.7 1.9 1.3 1 1 2.1 2.2 4.6 2.2 2.6 0 4.2-1.3 4.9-3.9-1 1.3-2.1 1.8-3.4 1.5-.7-.2-1.3-.7-1.9-1.3C15.6 7.2 14.5 6 12 6ZM7.1 12.1c-2.6 0-4.2 1.3-4.9 3.9 1-1.3 2.1-1.8 3.4-1.5.7.2 1.3.7 1.9 1.3 1 1 2.1 2.2 4.6 2.2 2.6 0 4.2-1.3 4.9-3.9-1 1.3-2.1 1.8-3.4 1.5-.7-.2-1.3-.7-1.9-1.3-1-1-2.1-2.2-4.6-2.2Z"
            fill="#38bdf8"
          />
        </svg>
      );

    case 'vite':
      return (
        <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
          <path d="M21 4.5 12.4 20a.6.6 0 0 1-1 0L3 4.5a.6.6 0 0 1 .6-.9l8.4 1.5 8.4-1.5a.6.6 0 0 1 .6.9Z" fill="#a855f7" />
          <path d="M16.2 3.2 10.6 4.3l-.8 7.1 2.6-.6-.7 5 4.8-7.4-2.5.5 2.2-5.7Z" fill="#facc15" />
        </svg>
      );

    case 'fastapi':
      return (
        <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
          <circle cx="12" cy="12" r="9.5" fill="#059669" />
          <path d="M13 6.2 7.8 13.2h3.7L10.8 18l5.4-7h-3.7l.5-4.8Z" fill="#ffffff" />
        </svg>
      );

    case 'pydantic':
      return (
        <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
          <path d="M12 2.8 4.5 6.2v5.4c0 4.7 3.2 8.7 7.5 9.8 4.3-1.1 7.5-5.1 7.5-9.8V6.2L12 2.8Z" stroke="#e879f9" strokeWidth="1.8" fill="rgba(232,121,249,0.16)" />
          <path d="m8.8 12.2 2.2 2.2 4.4-4.6" stroke="#ffffff" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      );

    case 'pytest':
      return (
        <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
          <path d="M9 3h6M10 3v5.2L5.2 17.5A2 2 0 0 0 7 20.4h10a2 2 0 0 0 1.8-2.9L14 8.2V3" stroke="#38bdf8" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />
          <path d="M7.5 15.5h9" stroke="#7DE2DF" strokeWidth="1.7" strokeLinecap="round" />
        </svg>
      );

    case 'css':
      return (
        <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
          <path d="M4 3.5h16l-1.5 14.8L12 20.5l-6.5-2.2L4 3.5Z" fill="#2563eb" />
          <path d="M8 8h8l-.5 3H9.5l.2 2h5.1l-.4 3-2.4.8-2.4-.8-.2-1.8" stroke="#ffffff" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      );

    case 'html':
      return (
        <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
          <path d="M4 3.5h16l-1.5 14.8L12 20.5l-6.5-2.2L4 3.5Z" fill="#ea580c" />
          <path d="m9 9-2.2 3L9 15M15 9l2.2 3L15 15M13 8.5 11 15.5" stroke="#ffffff" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      );

    case 'dockerfile':
      return (
        <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
          <rect x="4" y="9" width="3.5" height="3" rx="0.5" fill="#38bdf8" />
          <rect x="8.3" y="9" width="3.5" height="3" rx="0.5" fill="#38bdf8" />
          <rect x="12.6" y="9" width="3.5" height="3" rx="0.5" fill="#38bdf8" />
          <rect x="8.3" y="5.2" width="3.5" height="3" rx="0.5" fill="#60a5fa" />
          <rect x="12.6" y="5.2" width="3.5" height="3" rx="0.5" fill="#60a5fa" />
          <path d="M3 13.5h15.5c1.5 0 2.7-.8 3-2-1.1-.4-2.1-.1-2.6.5H3.5c0 4 2.5 6.8 7.2 6.8 4.4 0 7.7-2.2 9.1-5.3H3Z" fill="#0ea5e9" />
        </svg>
      );

    case 'go':
      return (
        <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
          <rect x="2.5" y="5.5" width="19" height="13" rx="6.5" fill="#06b6d4" />
          <text
            x="12"
            y="15"
            textAnchor="middle"
            fill="#1A1D2E"
            fontSize="8.5"
            fontWeight="800"
            fontFamily="JetBrains Mono, monospace"
          >
            GO
          </text>
        </svg>
      );

    case 'rust':
      return (
        <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
          <circle cx="12" cy="12" r="7.5" stroke="#fb923c" strokeWidth="2.2" strokeDasharray="3 2" />
          <text
            x="12"
            y="15"
            textAnchor="middle"
            fill="#fdba74"
            fontSize="8.5"
            fontWeight="800"
            fontFamily="JetBrains Mono, monospace"
          >
            RS
          </text>
        </svg>
      );

    case 'postgresql':
    case 'sqlalchemy':
    case 'mongodb':
    case 'redis':
    case 'prisma':
    case 'sql':
    case 'psycopg2-binary':
      return (
        <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
          <ellipse cx="12" cy="6.5" rx="7" ry="2.8" stroke="#fbbf24" strokeWidth="1.7" fill="rgba(251,191,36,0.16)" />
          <path d="M5 6.5v5c0 1.55 3.13 2.8 7 2.8s7-1.25 7-2.8v-5" stroke="#fbbf24" strokeWidth="1.7" />
          <path d="M5 11.5v5c0 1.55 3.13 2.8 7 2.8s7-1.25 7-2.8v-5" stroke="#fbbf24" strokeWidth="1.7" />
        </svg>
      );

    case 'shell':
      return (
        <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
          <rect x="3" y="4.5" width="18" height="15" rx="3" stroke="#94a3b8" strokeWidth="1.6" fill="rgba(148,163,184,0.12)" />
          <path d="m7.5 9.5 3 2.5-3 2.5M12 14.5h4.5" stroke="#7DE2DF" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      );

    default: {
      const cleaned = name.replace(/^@[^/]+\//, '').replace(/[^A-Za-z0-9]/g, '');
      const abbr = (cleaned.slice(0, 2) || 'PK').toUpperCase();
      return (
        <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
          <rect x="3" y="3" width="18" height="18" rx="5" stroke="currentColor" strokeWidth="1.6" fill="rgba(255,255,255,0.06)" />
          <text
            x="12"
            y="15.2"
            textAnchor="middle"
            fill="currentColor"
            fontSize="8.5"
            fontWeight="700"
            fontFamily="JetBrains Mono, monospace"
          >
            {abbr}
          </text>
        </svg>
      );
    }
  }
};
