import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  Calendar,
  CheckCircle2,
  Gift,
  KeyRound,
  Lock,
  Plus,
  Save,
  Send,
  ShieldCheck,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { api, ApiError } from '../api';
import { EventStatusBadge, SubmissionBadge } from '../components/StatusBadge';
import type { ChecklistItem, PortalResponse } from '../types';

export function ParticipantPortal() {
  const { token = '' } = useParams();

  const [pin, setPin] = useState('');
  const [pinInput, setPinInput] = useState('');
  const [portal, setPortal] = useState<PortalResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [banner, setBanner] = useState('');

  // Checklist form state
  const [displayName, setDisplayName] = useState('');
  const [giftPreferences, setGiftPreferences] = useState('');
  const [specificSuggestions, setSpecificSuggestions] = useState('');
  const [dislikes, setDislikes] = useState('');
  const [additionalNotes, setAdditionalNotes] = useState('');
  const [items, setItems] = useState<ChecklistItem[]>([]);
  const [saving, setSaving] = useState(false);

  // PIN management modal
  const [showPinModal, setShowPinModal] = useState(false);
  const [newPin, setNewPin] = useState('');
  const [pinSaveError, setPinSaveError] = useState('');

  const loadPortal = useCallback(
    async (activePin = pin) => {
      setLoading(true);
      setError('');
      try {
        const res = await api.portal.get(token, activePin || undefined);
        setPortal(res);
        if (!res.requiresPin && res.checklist) {
          setDisplayName(res.checklist.displayName);
          setGiftPreferences(res.checklist.giftPreferences);
          setSpecificSuggestions(res.checklist.specificSuggestions);
          setDislikes(res.checklist.dislikes);
          setAdditionalNotes(res.checklist.additionalNotes);
          setItems(res.checklist.items);
        }
      } catch (err) {
        if (err instanceof ApiError && err.status === 401) {
          setPortal((prev) => ({
            requiresPin: true,
            error: err.message,
            eventName: prev?.eventName,
            participantName: prev?.participantName,
          }));
        } else {
          setError(err instanceof ApiError ? err.message : 'Unable to load portal.');
        }
      } finally {
        setLoading(false);
      }
    },
    [token, pin]
  );

  useEffect(() => {
    loadPortal();
  }, [loadPortal]);

  async function handleUnlockPin(e: FormEvent) {
    e.preventDefault();
    setPin(pinInput);
    await loadPortal(pinInput);
  }

  function addItemRow() {
    setItems((prev) => [
      ...prev,
      {
        title: '',
        category: 'desired_item',
        notes: '',
        priority: 'nice_to_have',
      },
    ]);
  }

  function updateItem(index: number, patch: Partial<ChecklistItem>) {
    setItems((prev) => prev.map((it, idx) => (idx === index ? { ...it, ...patch } : it)));
  }

  function removeItem(index: number) {
    setItems((prev) => prev.filter((_, idx) => idx !== index));
  }

  async function handleSaveChecklist(submit: boolean) {
    setError('');
    setBanner('');
    setSaving(true);
    try {
      const res = await api.portal.saveChecklist(
        token,
        {
          displayName,
          giftPreferences,
          specificSuggestions,
          dislikes,
          additionalNotes,
          items: items.map((it) => ({
            title: it.title,
            category: it.category,
            notes: it.notes,
            priority: it.priority,
          })),
          submit,
        },
        pin || undefined
      );
      setBanner(
        submit
          ? 'Your checklist has been submitted! You are now eligible for the random assignment.'
          : 'Draft saved. Remember to click "Submit Checklist" before distribution.'
      );
      if (res.checklist) {
        setItems(res.checklist.items);
      }
      await loadPortal();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to save checklist.');
    } finally {
      setSaving(false);
    }
  }

  async function handlePinUpdate(e: FormEvent) {
    e.preventDefault();
    setPinSaveError('');
    try {
      await api.portal.setPin(
        token,
        { currentPin: pin || undefined, newPin },
        pin || undefined
      );
      setPin(newPin);
      setNewPin('');
      setShowPinModal(false);
      setBanner(newPin ? 'Personal PIN enabled for your portal.' : 'Personal PIN removed.');
      await loadPortal(newPin);
    } catch (err) {
      setPinSaveError(err instanceof ApiError ? err.message : 'Failed to update PIN.');
    }
  }

  if (loading && !portal) {
    return (
      <div className="min-h-screen bg-[#FAF7F2] p-12 text-center text-sm text-stone-500">
        Loading your Manito-Manita portal...
      </div>
    );
  }

  if (error && !portal) {
    return (
      <div className="min-h-screen bg-[#FAF7F2] p-12 text-center">
        <div className="mx-auto max-w-md rounded-2xl border border-stone-200 bg-white p-8 shadow-xs">
          <h1 className="font-display text-xl font-bold text-stone-900">Portal Unavailable</h1>
          <p className="mt-2 text-sm text-red-700">{error}</p>
          <Link
            to="/"
            className="mt-5 inline-block rounded-xl bg-[#1B4332] px-4 py-2 text-xs font-semibold text-white"
          >
            Back to Home
          </Link>
        </div>
      </div>
    );
  }

  if (portal?.requiresPin) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#FAF7F2] p-6">
        <div className="w-full max-w-md rounded-2xl border border-stone-200 bg-white p-7 shadow-sm">
          <div className="mb-4 flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#1B4332]/10 text-[#1B4332]">
              <Lock className="h-5 w-5" />
            </div>
            <div>
              <h1 className="font-display text-xl font-bold">{portal.eventName || 'Participant Portal'}</h1>
              <p className="text-xs text-stone-500">
                Enter your personal PIN to unlock {portal.participantName}'s portal
              </p>
            </div>
          </div>

          <form onSubmit={handleUnlockPin} className="space-y-4">
            <input
              type="password"
              value={pinInput}
              onChange={(e) => setPinInput(e.target.value)}
              placeholder="Enter PIN"
              className="min-h-[44px] w-full rounded-xl border border-stone-300 px-3.5 py-2.5 text-base focus:border-[#1B4332] focus:outline-none sm:text-sm"
              required
            />
            {portal.error && <p className="text-xs font-medium text-red-700">{portal.error}</p>}
            <button
              type="submit"
              className="min-h-[44px] w-full rounded-xl bg-[#1B4332] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#143326]"
            >
              Unlock Portal
            </button>
          </form>
        </div>
      </div>
    );
  }

  if (!portal?.event || !portal.participant || !portal.checklist) {
    return null;
  }

  const { event, participant, submissionStatus, assignedChecklist } = portal;
  const isDistributed = event.status === 'distributed';

  return (
    <div className={`min-h-screen bg-[#FAF7F2] ${!isDistributed ? 'pb-24 sm:pb-8' : 'pb-8'}`}>
      <header className="border-b border-stone-200 bg-white">
        <div className="mx-auto flex max-w-4xl flex-wrap items-center justify-between gap-3 px-4 py-3.5 sm:px-6 sm:py-4">
          <div className="flex min-w-0 items-center gap-3">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#B23A2E] text-white">
              <Gift className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="font-display truncate text-lg font-bold text-[#1E2421] sm:text-xl">{event.name}</h1>
                <EventStatusBadge status={event.status} />
              </div>
              <p className="mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs text-stone-500">
                <span className="inline-flex items-center gap-1">
                  <Calendar className="h-3.5 w-3.5" /> {event.eventDate}
                </span>
                <span>Welcome, {participant.name}</span>
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => {
              setPinSaveError('');
              setShowPinModal(true);
            }}
            className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-stone-200 px-3 py-1.5 text-xs font-semibold text-stone-700 hover:bg-stone-50"
          >
            <KeyRound className="h-3.5 w-3.5" />
            {participant.hasPin ? 'Change / Remove PIN' : 'Add Security PIN'}
          </button>
        </div>
      </header>

      <main className="mx-auto max-w-4xl space-y-5 px-4 py-6 sm:space-y-6 sm:px-6 sm:py-8">
        {event.description && (
          <div className="rounded-2xl border border-stone-200 bg-white px-5 py-4 text-xs leading-relaxed text-stone-600">
            <span className="font-semibold text-stone-800">Event Notes: </span>
            {event.description}
          </div>
        )}

        {banner && (
          <div className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs font-medium text-emerald-900">
            <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-700" />
            <span>{banner}</span>
          </div>
        )}

        {error && (
          <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs font-medium text-red-800">
            {error}
          </div>
        )}

        {/* ASSIGNED CHECKLIST SECTION (Visible only after distribution) */}
        {isDistributed && assignedChecklist && (
          <section className="rounded-2xl border-2 border-[#1B4332] bg-white p-5 shadow-sm sm:p-7">
            <div className="mb-5 flex flex-wrap items-start justify-between gap-3 border-b border-stone-100 pb-4">
              <div>
                <span className="inline-flex items-center gap-1.5 rounded-full bg-[#1B4332]/10 px-3 py-1 text-xs font-semibold text-[#1B4332]">
                  <Sparkles className="h-3.5 w-3.5" /> Your Manito-Manita Assignment
                </span>
                <h2 className="mt-2 font-display text-xl font-bold text-[#1E2421] sm:text-2xl">
                  You are buying a gift for: {assignedChecklist.displayName}
                </h2>
                <p className="mt-1 text-xs text-stone-500">
                  Distributed on {new Date(assignedChecklist.distributionDate).toLocaleString()} (Round #{assignedChecklist.distributionRound})
                </p>
              </div>
              <span className="inline-flex items-center gap-1.5 rounded-xl bg-stone-100 px-3 py-1.5 text-[11px] font-semibold text-stone-600">
                <ShieldCheck className="h-3.5 w-3.5 text-[#1B4332]" /> Read-Only & Private
              </span>
            </div>

            <div className="space-y-4 text-sm">
              {assignedChecklist.giftPreferences && (
                <div className="rounded-xl bg-[#FAF7F2] p-4">
                  <p className="text-xs font-bold uppercase tracking-wide text-[#1B4332]">
                    Gift Preferences
                  </p>
                  <p className="mt-1 whitespace-pre-line text-stone-800">
                    {assignedChecklist.giftPreferences}
                  </p>
                </div>
              )}

              {assignedChecklist.items.length > 0 && (
                <div>
                  <p className="mb-2 text-xs font-bold uppercase tracking-wide text-stone-600">
                    Desired Items & Suggestions
                  </p>
                  <ul className="space-y-2">
                    {assignedChecklist.items.map((item, idx) => (
                      <li
                        key={item.id ?? idx}
                        className="flex flex-col justify-between gap-2 rounded-xl border border-stone-200 p-3.5 sm:flex-row sm:items-center"
                      >
                        <div>
                          <p className="font-semibold text-stone-900">{item.title}</p>
                          {item.notes && <p className="mt-0.5 text-xs text-stone-500">{item.notes}</p>}
                        </div>
                        <div className="flex shrink-0 items-center gap-2 text-[11px] font-semibold">
                          <span className="rounded-md bg-stone-100 px-2 py-0.5 text-stone-600">
                            {item.category === 'specific_suggestion' ? 'Specific Idea' : 'Desired Item'}
                          </span>
                          <span className="rounded-md bg-[#1B4332]/10 px-2 py-0.5 text-[#1B4332]">
                            {item.priority.replaceAll('_', ' ')}
                          </span>
                        </div>
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {assignedChecklist.specificSuggestions && (
                <div className="rounded-xl border border-stone-200 p-4">
                  <p className="text-xs font-bold uppercase tracking-wide text-stone-600">
                    Specific Gift Suggestions
                  </p>
                  <p className="mt-1 whitespace-pre-line text-stone-800">
                    {assignedChecklist.specificSuggestions}
                  </p>
                </div>
              )}

              {assignedChecklist.dislikes && (
                <div className="rounded-xl border border-red-200 bg-red-50/70 p-4">
                  <p className="text-xs font-bold uppercase tracking-wide text-[#B23A2E]">
                    Things They Do Not Want to Receive
                  </p>
                  <p className="mt-1 whitespace-pre-line text-stone-800">
                    {assignedChecklist.dislikes}
                  </p>
                </div>
              )}

              {assignedChecklist.additionalNotes && (
                <div className="rounded-xl border border-stone-200 p-4">
                  <p className="text-xs font-bold uppercase tracking-wide text-stone-600">
                    Additional Notes & Instructions
                  </p>
                  <p className="mt-1 whitespace-pre-line text-stone-800">
                    {assignedChecklist.additionalNotes}
                  </p>
                </div>
              )}
            </div>

            <div className="mt-5 flex items-center gap-2 rounded-xl bg-stone-50 px-4 py-3 text-xs text-stone-600">
              <Lock className="h-3.5 w-3.5 shrink-0 text-[#1B4332]" />
              <span>
                Confidentiality guarantee: You can only view the checklist assigned to you. Who received your checklist and all other matches remain hidden.
              </span>
            </div>
          </section>
        )}

        {/* OWN CHECKLIST SECTION */}
        <section className="rounded-2xl border border-stone-200 bg-white p-5 shadow-xs sm:p-7">
          <div className="mb-5 flex flex-wrap items-center justify-between gap-3 border-b border-stone-100 pb-4 sm:mb-6">
            <div>
              <div className="flex flex-wrap items-center gap-2.5">
                <h2 className="font-display text-lg font-bold sm:text-xl">Your Gift Checklist</h2>
                {submissionStatus && <SubmissionBadge status={submissionStatus} />}
              </div>
              <p className="mt-1 text-xs text-stone-500">
                {isDistributed
                  ? 'Distribution is complete, so your checklist is now locked as submitted.'
                  : 'Complete and submit your checklist so your organizer can include you in the random distribution.'}
              </p>
            </div>
            <span className="rounded-lg bg-stone-100 px-3 py-1.5 font-mono text-xs text-stone-600">
              Code: {participant.accessCode}
            </span>
          </div>

          <div className="space-y-5">
            <div>
              <label className="mb-1.5 block text-xs font-semibold text-stone-700">
                Name Shown on Your Checklist *
              </label>
              <input
                type="text"
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                disabled={isDistributed}
                className="min-h-[42px] w-full rounded-xl border border-stone-300 px-3.5 py-2.5 text-base disabled:bg-stone-50 disabled:text-stone-600 sm:text-sm"
                required
              />
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-semibold text-stone-700">
                General Gift Preferences
              </label>
              <textarea
                rows={3}
                value={giftPreferences}
                onChange={(e) => setGiftPreferences(e.target.value)}
                disabled={isDistributed}
                placeholder="Favorite colors, hobbies, shirt size, coffee/tea lover, book genres, etc."
                className="w-full rounded-xl border border-stone-300 px-3.5 py-2.5 text-base disabled:bg-stone-50 disabled:text-stone-600 sm:text-sm"
              />
            </div>

            {/* Structured Checklist Items */}
            <div>
              <div className="mb-2 flex items-center justify-between">
                <label className="text-xs font-semibold text-stone-700">
                  Desired Items Checklist
                </label>
                {!isDistributed && (
                  <button
                    type="button"
                    onClick={addItemRow}
                    className="inline-flex min-h-[36px] items-center gap-1 rounded-lg border border-stone-200 px-3 py-1.5 text-xs font-semibold text-[#1B4332] hover:bg-stone-50"
                  >
                    <Plus className="h-3.5 w-3.5" /> Add Item
                  </button>
                )}
              </div>

              {items.length === 0 ? (
                <div className="rounded-xl border border-dashed border-stone-200 p-4 text-center text-xs text-stone-500">
                  No specific items added yet. Click "Add Item" to list desired gifts.
                </div>
              ) : (
                <div className="space-y-3">
                  {items.map((item, idx) => (
                    <div
                      key={idx}
                      className="grid gap-2.5 rounded-xl border border-stone-200 bg-stone-50/70 p-3 sm:grid-cols-12 sm:gap-2"
                    >
                      <input
                        type="text"
                        value={item.title}
                        onChange={(e) => updateItem(idx, { title: e.target.value })}
                        disabled={isDistributed}
                        placeholder="Item name (e.g. Insulated tumbler)"
                        className="min-h-[40px] rounded-lg border border-stone-300 bg-white px-3 py-1.5 text-base sm:col-span-5 sm:min-h-0 sm:text-xs"
                      />
                      <select
                        value={item.priority}
                        onChange={(e) =>
                          updateItem(idx, {
                            priority: e.target.value as ChecklistItem['priority'],
                          })
                        }
                        disabled={isDistributed}
                        className="min-h-[40px] rounded-lg border border-stone-300 bg-white px-2.5 py-1.5 text-base sm:col-span-3 sm:min-h-0 sm:text-xs"
                      >
                        <option value="must_have">Must Have</option>
                        <option value="nice_to_have">Nice to Have</option>
                        <option value="flexible">Flexible</option>
                      </select>
                      <input
                        type="text"
                        value={item.notes}
                        onChange={(e) => updateItem(idx, { notes: e.target.value })}
                        disabled={isDistributed}
                        placeholder="Color / link / size"
                        className="min-h-[40px] rounded-lg border border-stone-300 bg-white px-3 py-1.5 text-base sm:col-span-3 sm:min-h-0 sm:text-xs"
                      />
                      {!isDistributed && (
                        <button
                          type="button"
                          onClick={() => removeItem(idx)}
                          className="flex min-h-[38px] items-center justify-center gap-1.5 rounded-lg border border-red-200 bg-white text-xs font-semibold text-red-700 hover:bg-red-50 sm:col-span-1 sm:min-h-0 sm:border-0 sm:bg-transparent sm:text-stone-400"
                        >
                          <Trash2 className="h-4 w-4" />
                          <span className="sm:hidden">Remove Item</span>
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-semibold text-stone-700">
                Specific Gift Suggestions
              </label>
              <textarea
                rows={2}
                value={specificSuggestions}
                onChange={(e) => setSpecificSuggestions(e.target.value)}
                disabled={isDistributed}
                placeholder="Specific brands, gift cards, or exact items you'd love to receive"
                className="w-full rounded-xl border border-stone-300 px-3.5 py-2.5 text-base disabled:bg-stone-50 disabled:text-stone-600 sm:text-sm"
              />
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-semibold text-[#B23A2E]">
                Things You Do Not Want to Receive (Allergies / Dislikes)
              </label>
              <textarea
                rows={2}
                value={dislikes}
                onChange={(e) => setDislikes(e.target.value)}
                disabled={isDistributed}
                placeholder="Scented candles, nuts/allergies, mugs, novelty socks, etc."
                className="w-full rounded-xl border border-stone-300 px-3.5 py-2.5 text-base disabled:bg-stone-50 disabled:text-stone-600 sm:text-sm"
              />
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-semibold text-stone-700">
                Additional Notes or Delivery Instructions
              </label>
              <textarea
                rows={2}
                value={additionalNotes}
                onChange={(e) => setAdditionalNotes(e.target.value)}
                disabled={isDistributed}
                placeholder="Any extra hints or wrapping/delivery notes"
                className="w-full rounded-xl border border-stone-300 px-3.5 py-2.5 text-base disabled:bg-stone-50 disabled:text-stone-600 sm:text-sm"
              />
            </div>

            {!isDistributed && (
              <div className="hidden flex-wrap items-center justify-end gap-3 border-t border-stone-100 pt-4 sm:flex">
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => handleSaveChecklist(false)}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-stone-300 px-4 py-2.5 text-xs font-semibold text-stone-700 hover:bg-stone-50 disabled:opacity-60"
                >
                  <Save className="h-3.5 w-3.5" />
                  Save Draft
                </button>
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => handleSaveChecklist(true)}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-[#1B4332] px-5 py-2.5 text-xs font-semibold text-white hover:bg-[#143326] disabled:opacity-60"
                >
                  <Send className="h-3.5 w-3.5" />
                  {submissionStatus === 'submitted' ? 'Update Submitted Checklist' : 'Submit Checklist'}
                </button>
              </div>
            )}
          </div>
        </section>
      </main>

      {/* Mobile Sticky Action Bar for Checklist Save/Submit */}
      {!isDistributed && (
        <div className="fixed inset-x-0 bottom-0 z-40 grid grid-cols-2 gap-2.5 border-t border-stone-200 bg-white/95 px-4 pt-3 backdrop-blur pb-safe sm:hidden">
          <button
            type="button"
            disabled={saving}
            onClick={() => handleSaveChecklist(false)}
            className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border border-stone-300 bg-white px-3 py-2 text-xs font-semibold text-stone-700 disabled:opacity-60"
          >
            <Save className="h-3.5 w-3.5" />
            Save Draft
          </button>
          <button
            type="button"
            disabled={saving}
            onClick={() => handleSaveChecklist(true)}
            className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl bg-[#1B4332] px-3 py-2 text-xs font-semibold text-white disabled:opacity-60"
          >
            <Send className="h-3.5 w-3.5" />
            {submissionStatus === 'submitted' ? 'Update Submit' : 'Submit List'}
          </button>
        </div>
      )}

      {/* PIN Modal */}
      {showPinModal && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 p-0 sm:items-center sm:p-4">
          <div className="max-h-[90dvh] w-full max-w-sm overflow-y-auto rounded-t-3xl bg-white p-6 pb-safe shadow-xl sm:rounded-2xl">
            <h3 className="font-display text-lg font-bold">
              {participant.hasPin ? 'Update Personal PIN' : 'Protect Your Portal with a PIN'}
            </h3>
            <p className="mt-1 text-xs text-stone-500">
              {participant.hasPin
                ? 'Enter a new 4-12 character PIN, or leave blank to remove your PIN.'
                : 'Add an optional 4-12 character PIN so only you can open your link.'}
            </p>
            <form onSubmit={handlePinUpdate} className="mt-4 space-y-3">
              <input
                type="password"
                value={newPin}
                onChange={(e) => setNewPin(e.target.value)}
                placeholder={participant.hasPin ? 'New PIN (or empty to remove)' : '4-12 alphanumeric chars'}
                className="min-h-[42px] w-full rounded-xl border border-stone-300 px-3 py-2 text-base sm:text-sm"
              />
              {pinSaveError && <p className="text-xs text-red-700">{pinSaveError}</p>}
              <div className="flex flex-col-reverse gap-2 pt-1 sm:flex-row sm:justify-end">
                <button
                  type="button"
                  onClick={() => setShowPinModal(false)}
                  className="min-h-[44px] rounded-xl border border-stone-200 px-4 py-2 text-xs font-semibold text-stone-700"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="min-h-[44px] rounded-xl bg-[#1B4332] px-4 py-2 text-xs font-semibold text-white"
                >
                  Save PIN
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
