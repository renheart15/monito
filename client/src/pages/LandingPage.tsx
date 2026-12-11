import { useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { Gift, KeyRound, Lock, ShieldCheck, Shuffle, Sparkles } from 'lucide-react';
import { api, ApiError } from '../api';
import type { Organizer } from '../types';

interface LandingPageProps {
  onAuthenticated: (organizer: Organizer) => void;
}

export function LandingPage({ onAuthenticated }: LandingPageProps) {
  const navigate = useNavigate();
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [authError, setAuthError] = useState('');
  const [authLoading, setAuthLoading] = useState(false);

  const [accessCode, setAccessCode] = useState('');
  const [codeError, setCodeError] = useState('');
  const [codeLoading, setCodeLoading] = useState(false);

  async function handleAuthSubmit(e: FormEvent) {
    e.preventDefault();
    setAuthError('');
    setAuthLoading(true);
    try {
      const res =
        mode === 'login'
          ? await api.auth.login({ email, password })
          : await api.auth.register({ name, email, password });
      onAuthenticated(res.organizer);
    } catch (err) {
      setAuthError(err instanceof ApiError ? err.message : 'Unable to sign in.');
    } finally {
      setAuthLoading(false);
    }
  }

  async function handleParticipantLookup(e: FormEvent) {
    e.preventDefault();
    setCodeError('');
    setCodeLoading(true);
    try {
      const res = await api.portal.lookup(accessCode);
      navigate(`/p/${res.token}`);
    } catch (err) {
      setCodeError(err instanceof ApiError ? err.message : 'Access code not found.');
    } finally {
      setCodeLoading(false);
    }
  }

  return (
    <div className="min-h-screen bg-[#FAF7F2] text-[#1E2421]">
      <header className="border-b border-stone-200/80 bg-white/80 backdrop-blur">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-4 py-3.5 sm:px-6 sm:py-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#1B4332] text-white shadow-sm sm:h-10 sm:w-10">
              <Gift className="h-5 w-5" />
            </div>
            <div>
              <span className="font-display text-lg font-bold tracking-tight text-[#1B4332] sm:text-xl">
                Manito-Manita
              </span>
              <p className="text-[11px] text-stone-500 sm:text-xs">Private Secret Santa & Wishlist Exchange</p>
            </div>
          </div>
          <div className="hidden items-center gap-6 text-xs font-medium text-stone-600 sm:flex">
            <span className="flex items-center gap-1.5">
              <Shuffle className="h-3.5 w-3.5 text-[#B23A2E]" /> Guaranteed Derangement
            </span>
            <span className="flex items-center gap-1.5">
              <ShieldCheck className="h-3.5 w-3.5 text-[#1B4332]" /> Strict Assignment Privacy
            </span>
          </div>
        </div>
      </header>

      <main className="mx-auto grid max-w-6xl gap-7 px-4 py-7 sm:gap-10 sm:px-6 sm:py-12 lg:grid-cols-12 lg:items-start">
        {/* Left Hero & Participant Access */}
        <div className="space-y-6 sm:space-y-8 lg:col-span-6">
          <div className="space-y-3 sm:space-y-4">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-[#B23A2E]/10 px-3 py-1 text-xs font-semibold text-[#B23A2E]">
              <Sparkles className="h-3.5 w-3.5" /> Zero Self-Assignments • Zero Duplicates
            </span>
            <h1 className="font-display text-3xl font-bold leading-tight tracking-tight text-[#1E2421] sm:text-5xl">
              Organize your gift exchange with complete fairness and secrecy.
            </h1>
            <p className="text-sm leading-relaxed text-stone-600 sm:text-base">
              Create your Manito-Manita event, register participants, collect detailed wishlists,
              and run a mathematically verified random derangement once every checklist is in.
            </p>
          </div>

          {/* Participant Quick Entry Card */}
          <div className="rounded-2xl border border-stone-200 bg-white p-5 shadow-sm sm:p-6">
            <div className="mb-4 flex items-center gap-3">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[#B23A2E]/10 text-[#B23A2E]">
                <KeyRound className="h-5 w-5" />
              </div>
              <div>
                <h2 className="font-display text-lg font-bold">Participant Portal</h2>
                <p className="text-xs text-stone-500">
                  Have an invite code from your organizer? Submit your checklist or view your match.
                </p>
              </div>
            </div>

            <form onSubmit={handleParticipantLookup} className="space-y-3">
              <div className="flex flex-col gap-2.5 sm:flex-row">
                <input
                  type="text"
                  value={accessCode}
                  onChange={(e) => setAccessCode(e.target.value)}
                  placeholder="Enter access code (e.g. ABCD-2345)"
                  className="min-h-[44px] flex-1 rounded-xl border border-stone-300 bg-stone-50 px-4 py-2.5 font-mono text-base uppercase tracking-wider text-stone-900 placeholder:font-sans placeholder:text-sm placeholder:normal-case placeholder:tracking-normal placeholder:text-stone-400 focus:border-[#1B4332] focus:bg-white focus:outline-none sm:text-sm"
                  required
                />
                <button
                  type="submit"
                  disabled={codeLoading}
                  className="min-h-[44px] rounded-xl bg-[#B23A2E] px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-[#992F24] disabled:opacity-60"
                >
                  {codeLoading ? 'Opening...' : 'Open My Portal'}
                </button>
              </div>
              {codeError && (
                <p className="text-xs font-medium text-red-700">{codeError}</p>
              )}
            </form>
          </div>

          <div className="grid grid-cols-1 gap-3 pt-1 text-xs text-stone-600 sm:grid-cols-3 sm:gap-4 sm:pt-2">
            <div className="rounded-xl border border-stone-200/80 bg-white/70 p-3.5">
              <p className="font-semibold text-[#1B4332]">1. Collect</p>
              <p className="mt-1 text-stone-500">Track who submitted & who is still drafting.</p>
            </div>
            <div className="rounded-xl border border-stone-200/80 bg-white/70 p-3.5">
              <p className="font-semibold text-[#1B4332]">2. Distribute</p>
              <p className="mt-1 text-stone-500">One-to-one derangement only when 100% ready.</p>
            </div>
            <div className="rounded-xl border border-stone-200/80 bg-white/70 p-3.5">
              <p className="font-semibold text-[#1B4332]">3. Keep Secret</p>
              <p className="mt-1 text-stone-500">Participants see only their assigned wishlist.</p>
            </div>
          </div>
        </div>

        {/* Right Organizer Auth Card */}
        <div className="lg:col-span-6 lg:pl-6">
          <div className="rounded-2xl border border-stone-200 bg-white p-5 shadow-sm sm:p-7">
            <div className="mb-5 flex flex-wrap items-center justify-between gap-3 border-b border-stone-100 pb-4 sm:mb-6">
              <div className="flex items-center gap-2.5">
                <Lock className="h-5 w-5 text-[#1B4332]" />
                <h2 className="font-display text-lg font-bold sm:text-xl">
                  {mode === 'login' ? 'Organizer Sign In' : 'Create Organizer Account'}
                </h2>
              </div>
              <div className="flex rounded-lg bg-stone-100 p-1 text-xs font-semibold">
                <button
                  type="button"
                  onClick={() => {
                    setMode('login');
                    setAuthError('');
                  }}
                  className={`rounded-md px-3 py-1.5 transition ${
                    mode === 'login' ? 'bg-white text-[#1E2421] shadow-xs' : 'text-stone-500'
                  }`}
                >
                  Sign In
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMode('register');
                    setAuthError('');
                  }}
                  className={`rounded-md px-3 py-1.5 transition ${
                    mode === 'register' ? 'bg-white text-[#1E2421] shadow-xs' : 'text-stone-500'
                  }`}
                >
                  Register
                </button>
              </div>
            </div>

            <form onSubmit={handleAuthSubmit} className="space-y-4">
              {mode === 'register' && (
                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-stone-700">
                    Your Full Name
                  </label>
                  <input
                    type="text"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="Alex Rivera"
                    className="min-h-[44px] w-full rounded-xl border border-stone-300 px-3.5 py-2.5 text-base focus:border-[#1B4332] focus:outline-none sm:text-sm"
                    required
                  />
                </div>
              )}

              <div>
                <label className="mb-1.5 block text-xs font-semibold text-stone-700">
                  Email Address
                </label>
                <input
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="organizer@example.com"
                  className="min-h-[44px] w-full rounded-xl border border-stone-300 px-3.5 py-2.5 text-base focus:border-[#1B4332] focus:outline-none sm:text-sm"
                  required
                />
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-semibold text-stone-700">
                  Password {mode === 'register' && <span className="font-normal text-stone-400">(min. 8 characters)</span>}
                </label>
                <input
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  minLength={mode === 'register' ? 8 : 1}
                  className="min-h-[44px] w-full rounded-xl border border-stone-300 px-3.5 py-2.5 text-base focus:border-[#1B4332] focus:outline-none sm:text-sm"
                  required
                />
              </div>

              {authError && (
                <div className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-800">
                  {authError}
                </div>
              )}

              <button
                type="submit"
                disabled={authLoading}
                className="w-full rounded-xl bg-[#1B4332] px-4 py-3 text-sm font-semibold text-white transition hover:bg-[#143326] disabled:opacity-60"
              >
                {authLoading
                  ? 'Please wait...'
                  : mode === 'login'
                    ? 'Sign In to Organizer Dashboard'
                    : 'Create Account & Start Organizing'}
              </button>
            </form>
          </div>
        </div>
      </main>
    </div>
  );
}
