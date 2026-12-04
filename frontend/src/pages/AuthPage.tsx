import React, { useState } from 'react';
import { Eye, EyeOff, Github, Moon, Sun } from 'lucide-react';
import { BinaryBackdrop } from '../components/BinaryBackdrop';
import { ChamferGlassCard } from '../components/ChamferGlassCard';
import { PipelineTerminal } from '../components/PipelineTerminal';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';

export type AuthMode = 'login' | 'signup';

interface AuthPageProps {
  mode: AuthMode;
  onSwitchMode: (nextMode: AuthMode) => void;
  onAuthSuccess: () => void;
  onBackHome: () => void;
}

export const AuthPage: React.FC<AuthPageProps> = ({
  mode,
  onSwitchMode,
  onAuthSuccess,
  onBackHome,
}) => {
  const { login, signup, loginWithGithub, loading } = useAuth();
  const { isDark, toggleTheme } = useTheme();
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [githubPromptOpen, setGithubPromptOpen] = useState(false);
  const [githubUsername, setGithubUsername] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [tilt, setTilt] = useState({ x: 0, y: 0 });

  const isSignup = mode === 'signup';

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const nx = (e.clientX - rect.left) / rect.width - 0.5;
    const ny = (e.clientY - rect.top) / rect.height - 0.5;
    setTilt({ x: nx, y: ny });
  };

  const handlePointerLeave = () => {
    setTilt({ x: 0, y: 0 });
  };

  const validateForm = (): string | null => {
    if (isSignup && name.trim().length < 2) {
      return 'Please enter your name or username (at least 2 characters).';
    }
    if (!email.trim() || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      return 'Please enter a valid email address.';
    }
    if (password.length < 6) {
      return 'Password must be at least 6 characters.';
    }
    return null;
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const validationError = validateForm();
    if (validationError) {
      setError(validationError);
      return;
    }
    setError(null);
    try {
      if (isSignup) {
        await signup(name.trim(), email.trim(), password);
      } else {
        await login(email.trim(), password);
      }
      onAuthSuccess();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Authentication failed.');
    }
  };

  const handleGithubSubmit = async (e?: React.FormEvent) => {
    e?.preventDefault();
    const handle = (githubUsername.trim() || name.trim()).replace(/^@+/, '');
    if (!githubPromptOpen && !handle) {
      setError(null);
      setGithubPromptOpen(true);
      return;
    }
    if (handle.length < 2) {
      setError('Please enter your GitHub username (at least 2 characters).');
      return;
    }
    setError(null);
    try {
      await loginWithGithub(handle);
      onAuthSuccess();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'GitHub sign-in failed.');
    }
  };

  const passwordScore =
    password.length === 0
      ? 0
      : password.length < 6
      ? 1
      : /[A-Z]/.test(password) && /\d/.test(password) && password.length >= 8
      ? 3
      : 2;

  return (
    <div
      onPointerMove={handlePointerMove}
      onPointerLeave={handlePointerLeave}
      className="relative flex min-h-screen w-full items-center justify-center overflow-x-hidden px-5 py-4 text-[var(--cl-text)] sm:px-8 lg:h-screen lg:overflow-hidden lg:px-12"
      style={{
        background: 'var(--cl-bg-gradient)',
      }}
    >
      {/* Light / Dark mode toggle button */}
      <button
        type="button"
        onClick={toggleTheme}
        aria-label={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
        className="cl-card-strong fixed right-5 top-4 z-30 inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 font-mono text-xs font-medium text-[var(--cl-text)] transition hover:border-[var(--cl-border-strong)]"
      >
        {isDark ? (
          <>
            <Sun className="h-3.5 w-3.5 text-[#7DE2DF]" />
            <span>Light</span>
          </>
        ) : (
          <>
            <Moon className="h-3.5 w-3.5 text-[#1A1D2E]" />
            <span>Dark</span>
          </>
        )}
      </button>

      {/* Interactive 010101 binary matrix across the page background (behind all cards) */}
      <BinaryBackdrop density={34} baseOpacity={0.14} className="z-0" />

      {/* Subtle cursor-following ambient spotlight */}
      <div
        className="pointer-events-none absolute inset-0 z-0 transition-opacity duration-300"
        style={{
          background: `radial-gradient(620px circle at ${(tilt.x + 0.5) * 100}% ${
            (tilt.y + 0.5) * 100
          }%, rgba(53, 172, 190, 0.22), transparent 60%)`,
        }}
        aria-hidden="true"
      />

      {/* Decorative 3D-style glossy ribbon shapes with subtle pointer parallax */}
      <div
        className="pointer-events-none absolute -right-24 -top-24 z-0 transition-transform duration-300 ease-out"
        style={{ transform: `translate3d(${tilt.x * -24}px, ${tilt.y * -24}px, 0)` }}
        aria-hidden="true"
      >
        <svg
          className="animate-float-slow h-[300px] w-[300px] opacity-90 blur-[1px] sm:h-[400px] sm:w-[400px]"
          viewBox="0 0 400 400"
          fill="none"
        >
          <defs>
            <linearGradient id="ribbonTopRight" x1="40" y1="30" x2="340" y2="360" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#7DE2DF" />
              <stop offset="50%" stopColor="#35ACBE" />
              <stop offset="100%" stopColor="#1A1D2E" />
            </linearGradient>
          </defs>
          <path
            d="M 110,-20 C 125,115 160,210 265,245 C 335,268 380,245 430,205"
            stroke="url(#ribbonTopRight)"
            strokeWidth="74"
            strokeLinecap="round"
          />
          <path
            d="M 110,-20 C 125,115 160,210 265,245 C 335,268 380,245 430,205"
            stroke="rgba(255,255,255,0.28)"
            strokeWidth="16"
            strokeLinecap="round"
          />
        </svg>
      </div>

      <div
        className="pointer-events-none absolute -bottom-24 -left-24 z-0 transition-transform duration-300 ease-out"
        style={{ transform: `translate3d(${tilt.x * 24}px, ${tilt.y * 24}px, 0)` }}
        aria-hidden="true"
      >
        <svg
          className="animate-float-reverse h-[280px] w-[280px] opacity-85 blur-[1px] sm:h-[360px] sm:w-[360px]"
          viewBox="0 0 400 400"
          fill="none"
        >
          <defs>
            <linearGradient id="ribbonBottomLeft" x1="30" y1="60" x2="320" y2="350" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#7DE2DF" />
              <stop offset="50%" stopColor="#35ACBE" />
              <stop offset="100%" stopColor="#1A1D2E" />
            </linearGradient>
          </defs>
          <path
            d="M -20,165 C 90,145 215,215 210,305 C 205,365 135,390 45,420"
            stroke="url(#ribbonBottomLeft)"
            strokeWidth="68"
            strokeLinecap="round"
          />
          <path
            d="M -20,165 C 90,145 215,215 210,305 C 205,365 135,390 45,420"
            stroke="rgba(255,255,255,0.24)"
            strokeWidth="14"
            strokeLinecap="round"
          />
        </svg>
      </div>

      {/* Main 2-column grid centered cleanly inside the window */}
      <div className="relative z-10 mx-auto grid w-full max-w-6xl items-stretch gap-6 lg:grid-cols-2 lg:gap-10">
        {/* LEFT: Frosted-glass card with clean chamfered top-right corner */}
        <ChamferGlassCard>
          <div className="flex h-full flex-col justify-between">
            <div>
              {/* Top-left CodeLenz Logo — top-right chamfer stays unobstructed */}
              <div className="flex items-center gap-2.5 pr-20">
                <img
                  src="/codelenz-logo.svg"
                  alt="CodeLenz"
                  className="h-9 w-9 rounded-lg object-contain"
                />
                <span className="font-mono text-xl font-bold tracking-tight">
                  <span className="text-[var(--cl-text)]">Code</span>
                  <span className="text-[var(--cl-accent-pink)]">Lenz</span>
                </span>
              </div>

              {/* Studio label */}
              <p className="mt-5 font-mono text-[11px] uppercase tracking-[0.22em] text-[var(--cl-text-muted)]">
                CODE INTELLIGENCE + LAB
              </p>

              {/* Headline in Inter */}
              <h1 className="mt-2 font-sans text-3xl leading-[1.08] tracking-tight text-[var(--cl-text)] sm:text-4xl lg:text-[48px]">
                <span className="block font-normal">
                  {isSignup ? 'Create your' : "Let's see through"}
                </span>
                <span className="block font-bold">
                  {isSignup ? 'workspace' : 'your code'}
                </span>
              </h1>

              {/* Monospace subtext */}
              <p className="mt-3 font-mono text-[11px] uppercase tracking-[0.16em] text-[var(--cl-text-secondary)] sm:text-xs">
                ANALYZE ANY REPO. GENERATE TASKS. VALIDATE.
              </p>
            </div>

            {githubPromptOpen ? (
              <form onSubmit={handleGithubSubmit} className="mt-5 space-y-3" noValidate>
                <div>
                  <label className="mb-1.5 block font-mono text-[11px] uppercase tracking-wider text-[var(--cl-text-secondary)]">
                    GitHub Username
                  </label>
                  <input
                    type="text"
                    autoFocus
                    value={githubUsername}
                    onChange={(e) => setGithubUsername(e.target.value)}
                    placeholder="octocat"
                    className="glow-input w-full rounded-lg border border-[var(--cl-border)] bg-[var(--cl-surface-soft)] px-3.5 py-2.5 font-mono text-sm text-[var(--cl-text)] placeholder:text-[var(--cl-text-muted)] transition focus:outline-none"
                  />
                  <p className="mt-1.5 font-mono text-[11px] text-[var(--cl-text-muted)]">
                    Local preview mode: OAuth redirects require a configured GitHub OAuth App or Supabase provider.
                  </p>
                </div>

                {error && (
                  <p
                    role="alert"
                    className="rounded-lg border border-[#C18DB4]/60 bg-[#C18DB4]/15 px-3 py-2 font-mono text-xs text-[var(--cl-danger)]"
                  >
                    {error}
                  </p>
                )}

                <div className="space-y-2 pt-1">
                  <button
                    type="submit"
                    disabled={loading}
                    className="glow-btn inline-flex w-full items-center justify-center gap-2 rounded-lg px-5 py-2.5 font-mono text-xs font-semibold uppercase tracking-wider disabled:opacity-60"
                  >
                    <Github className="h-4 w-4" />
                    <span>{loading ? 'CONNECTING...' : 'SIGN IN WITH GITHUB USERNAME'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setGithubPromptOpen(false);
                      setError(null);
                    }}
                    className="w-full rounded-lg border border-[var(--cl-border)] bg-[var(--cl-surface-soft)] px-4 py-2 font-mono text-xs text-[var(--cl-text-secondary)] transition hover:text-[var(--cl-text)]"
                  >
                    Back to email login
                  </button>
                </div>
              </form>
            ) : (
              <form onSubmit={handleSubmit} className="mt-5 space-y-3" noValidate>
                {isSignup && (
                  <div>
                    <label className="mb-1 block font-mono text-[11px] uppercase tracking-wider text-[var(--cl-text-secondary)]">
                      Full Name
                    </label>
                    <input
                      type="text"
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      placeholder="Enter your name"
                      autoComplete="name"
                      className="glow-input w-full rounded-lg border border-[var(--cl-border)] bg-[var(--cl-surface-soft)] px-3.5 py-2 text-sm text-[var(--cl-text)] placeholder:text-[var(--cl-text-muted)] transition focus:outline-none"
                    />
                  </div>
                )}

                <div>
                  <label className="mb-1 block font-mono text-[11px] uppercase tracking-wider text-[var(--cl-text-secondary)]">
                    Email
                  </label>
                  <input
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="you@gmail.com"
                    autoComplete="email"
                    className="glow-input w-full rounded-lg border border-[var(--cl-border)] bg-[var(--cl-surface-soft)] px-3.5 py-2 text-sm text-[var(--cl-text)] placeholder:text-[var(--cl-text-muted)] transition focus:outline-none"
                  />
                </div>

                <div>
                  <div className="mb-1 flex items-center justify-between">
                    <label className="font-mono text-[11px] uppercase tracking-wider text-[var(--cl-text-secondary)]">
                      Password
                    </label>
                    {isSignup && password.length > 0 && (
                      <div className="flex items-center gap-1" aria-label="Password strength">
                        {[1, 2, 3].map((step) => (
                          <span
                            key={step}
                            className={`h-1.5 w-4 rounded-full transition ${
                              passwordScore >= step
                                ? step === 3
                                  ? 'bg-[#7DE2DF]'
                                  : 'bg-[#35ACBE]'
                                : 'bg-[var(--cl-track)]'
                            }`}
                          />
                        ))}
                      </div>
                    )}
                  </div>
                  <div className="relative">
                    <input
                      type={showPassword ? 'text' : 'password'}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="••••••••"
                      autoComplete={isSignup ? 'new-password' : 'current-password'}
                      className="glow-input w-full rounded-lg border border-[var(--cl-border)] bg-[var(--cl-surface-soft)] py-2 pl-3.5 pr-10 text-sm text-[var(--cl-text)] placeholder:text-[var(--cl-text-muted)] transition focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((prev) => !prev)}
                      aria-label={showPassword ? 'Hide password' : 'Show password'}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-[var(--cl-text-muted)] transition hover:text-[var(--cl-text)]"
                    >
                      {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    </button>
                  </div>
                </div>

                {error && (
                  <p
                    role="alert"
                    className="rounded-lg border border-[#C18DB4]/60 bg-[#C18DB4]/15 px-3 py-2 font-mono text-xs text-[var(--cl-danger)]"
                  >
                    {error}
                  </p>
                )}

                <div className="space-y-2 pt-1">
                  <button
                    type="submit"
                    disabled={loading}
                    className="glow-btn w-full rounded-lg px-5 py-2.5 font-mono text-xs font-semibold uppercase tracking-wider active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-60"
                  >
                    {loading ? 'AUTHENTICATING...' : isSignup ? 'SIGN UP' : 'LOG IN'}
                  </button>

                  <button
                    type="button"
                    onClick={() => handleGithubSubmit()}
                    disabled={loading}
                    className="inline-flex w-full items-center justify-center gap-2 rounded-lg border border-[var(--cl-border)] bg-[var(--cl-surface-soft)] px-5 py-2.5 font-mono text-xs font-medium uppercase tracking-wider text-[var(--cl-text)] transition hover:border-[var(--cl-border-strong)] active:scale-[0.99] disabled:opacity-60"
                  >
                    <Github className="h-4 w-4" />
                    <span>CONTINUE WITH GITHUB</span>
                  </button>
                </div>
              </form>
            )}

            {/* Footer links safely away from the chamfered corner */}
            <div className="mt-5 flex flex-wrap items-center justify-between gap-2 border-t border-[var(--cl-border)] pt-3.5 text-xs text-[var(--cl-text-secondary)]">
              <div className="flex items-center gap-2">
                <span>{isSignup ? 'Already have an account?' : 'New to CodeLenz?'}</span>
                <button
                  type="button"
                  onClick={() => {
                    setError(null);
                    setGithubPromptOpen(false);
                    onSwitchMode(isSignup ? 'login' : 'signup');
                  }}
                  className="font-mono font-semibold text-[var(--cl-text)] underline decoration-[var(--cl-accent-pink)] underline-offset-4 transition hover:text-[var(--cl-accent-pink)]"
                >
                  {isSignup ? 'Log in' : 'Sign up'}
                </button>
              </div>
              <button
                type="button"
                onClick={onBackHome}
                className="font-mono text-xs text-[var(--cl-text-muted)] transition hover:text-[var(--cl-text)]"
              >
                Skip to workspace →
              </button>
            </div>
          </div>
        </ChamferGlassCard>

        {/* RIGHT: Dark rounded (28px) interactive terminal window */}
        <PipelineTerminal />
      </div>
    </div>
  );
};
