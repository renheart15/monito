import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowLeft,
  Calendar,
  Check,
  CheckCircle2,
  ClipboardList,
  Copy,
  Edit3,
  Eye,
  EyeOff,
  Lock,
  RefreshCw,
  Shuffle,
  Trash2,
  Unlock,
  UserPlus,
  Users,
  XCircle,
} from 'lucide-react';
import { api, ApiError } from '../api';
import { EventStatusBadge, SubmissionBadge } from '../components/StatusBadge';
import type {
  CompiledChecklist,
  DistributionValidation,
  EventSummary,
  OrganizerAssignment,
  ParticipantRecord,
} from '../types';

type Tab = 'participants' | 'checklists' | 'distribution';

export function EventWorkspace() {
  const { eventId: rawId } = useParams();
  const eventId = Number(rawId);

  const [tab, setTab] = useState<Tab>('participants');
  const [event, setEvent] = useState<EventSummary | null>(null);
  const [participants, setParticipants] = useState<ParticipantRecord[]>([]);
  const [validation, setValidation] = useState<DistributionValidation | null>(null);
  const [checklists, setChecklists] = useState<CompiledChecklist[]>([]);
  const [assignments, setAssignments] = useState<OrganizerAssignment[]>([]);
  const [showAssignments, setShowAssignments] = useState(true);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [banner, setBanner] = useState('');
  const [copiedId, setCopiedId] = useState<number | null>(null);

  // Participant form state
  const [pName, setPName] = useState('');
  const [pEmail, setPEmail] = useState('');
  const [pGroup, setPGroup] = useState('');
  const [pNotes, setPNotes] = useState('');
  const [pSaving, setPSaving] = useState(false);
  const [pError, setPError] = useState('');

  // Edit participant modal
  const [editingParticipant, setEditingParticipant] = useState<ParticipantRecord | null>(null);
  const [editName, setEditName] = useState('');
  const [editEmail, setEditEmail] = useState('');
  const [editGroup, setEditGroup] = useState('');
  const [editNotes, setEditNotes] = useState('');

  // Edit event modal
  const [editingEvent, setEditingEvent] = useState(false);
  const [evName, setEvName] = useState('');
  const [evDesc, setEvDesc] = useState('');
  const [evDate, setEvDate] = useState('');

  // Redistribution & unlock modals
  const [showRedistributeModal, setShowRedistributeModal] = useState(false);
  const [redistributeConfirmText, setRedistributeConfirmText] = useState('');
  const [distributing, setDistributing] = useState(false);
  const [distError, setDistError] = useState('');

  const [showUnlockModal, setShowUnlockModal] = useState(false);
  const [unlockText, setUnlockText] = useState('');

  // Filters
  const [statusFilter, setStatusFilter] = useState<'all' | 'submitted' | 'draft' | 'not_started'>('all');

  const loadAll = useCallback(async () => {
    if (!Number.isInteger(eventId) || eventId <= 0) {
      setError('Invalid event ID.');
      setLoading(false);
      return;
    }
    setLoading(true);
    setError('');
    try {
      const [detailRes, checklistRes, assignRes] = await Promise.all([
        api.events.get(eventId),
        api.events.getChecklists(eventId),
        api.events.getAssignments(eventId),
      ]);
      setEvent(detailRes.event);
      setParticipants(detailRes.participants);
      setValidation(detailRes.validation);
      setChecklists(checklistRes.checklists);
      setAssignments(assignRes.assignments);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to load event.');
    } finally {
      setLoading(false);
    }
  }, [eventId]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  function copyPortalLink(participant: ParticipantRecord) {
    const url = `${window.location.origin}/p/${participant.accessToken}`;
    navigator.clipboard.writeText(url);
    setCopiedId(participant.id);
    setTimeout(() => setCopiedId(null), 2000);
  }

  async function handleAddParticipant(e: FormEvent) {
    e.preventDefault();
    setPError('');
    setPSaving(true);
    try {
      await api.events.addParticipant(eventId, {
        name: pName,
        email: pEmail,
        departmentOrGroup: pGroup,
        notes: pNotes,
      });
      setPName('');
      setPEmail('');
      setPGroup('');
      setPNotes('');
      setBanner(`Added ${pName} and generated their private portal link.`);
      await loadAll();
    } catch (err) {
      setPError(err instanceof ApiError ? err.message : 'Failed to add participant.');
    } finally {
      setPSaving(false);
    }
  }

  function openEditParticipant(p: ParticipantRecord) {
    setEditingParticipant(p);
    setEditName(p.name);
    setEditEmail(p.email);
    setEditGroup(p.departmentOrGroup);
    setEditNotes(p.notes);
  }

  async function handleUpdateParticipant(e: FormEvent) {
    e.preventDefault();
    if (!editingParticipant) return;
    try {
      await api.events.updateParticipant(eventId, editingParticipant.id, {
        name: editName,
        email: editEmail,
        departmentOrGroup: editGroup,
        notes: editNotes,
      });
      setEditingParticipant(null);
      await loadAll();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to update participant.');
    }
  }

  async function handleDeleteParticipant(p: ParticipantRecord) {
    if (!window.confirm(`Remove ${p.name} and their checklist from this event?`)) return;
    try {
      await api.events.deleteParticipant(eventId, p.id);
      await loadAll();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to remove participant.');
    }
  }

  async function handleUpdateEvent(e: FormEvent) {
    e.preventDefault();
    try {
      await api.events.update(eventId, {
        name: evName,
        description: evDesc,
        eventDate: evDate,
      });
      setEditingEvent(false);
      await loadAll();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to update event.');
    }
  }

  async function handleDistribute(confirmRedistribute = false) {
    setDistError('');
    setDistributing(true);
    try {
      const res = await api.events.distribute(eventId, {
        confirmRedistribute,
        confirmationText: confirmRedistribute ? redistributeConfirmText : '',
      });
      setShowRedistributeModal(false);
      setRedistributeConfirmText('');
      setBanner(
        `Random distribution complete (Round #${res.distribution.distributionRound}): ${res.distribution.totalAssigned} participants matched with zero self-assignments.`
      );
      setTab('distribution');
      await loadAll();
    } catch (err) {
      setDistError(err instanceof ApiError ? err.message : 'Distribution failed.');
    } finally {
      setDistributing(false);
    }
  }

  async function handleUnlockDistribution(e: FormEvent) {
    e.preventDefault();
    setDistError('');
    try {
      await api.events.resetDistribution(eventId, unlockText);
      setShowUnlockModal(false);
      setUnlockText('');
      setBanner('Assignments cleared. Participant management and checklists are unlocked.');
      await loadAll();
    } catch (err) {
      setDistError(err instanceof ApiError ? err.message : 'Failed to unlock event.');
    }
  }

  if (loading) {
    return (
      <div className="min-h-screen bg-[#FAF7F2] p-10 text-center text-sm text-stone-500">
        Loading event workspace...
      </div>
    );
  }

  if (!event) {
    return (
      <div className="min-h-screen bg-[#FAF7F2] p-10 text-center">
        <p className="text-sm text-red-700">{error || 'Event not found.'}</p>
        <Link to="/" className="mt-4 inline-block text-sm font-semibold text-[#1B4332] underline">
          Back to Dashboard
        </Link>
      </div>
    );
  }

  const isDistributed = event.status === 'distributed';
  const filteredParticipants = participants.filter(
    (p) => statusFilter === 'all' || p.submissionStatus === statusFilter
  );
  const filteredChecklists = checklists.filter(
    (c) => statusFilter === 'all' || c.submissionStatus === statusFilter
  );

  return (
    <div className="min-h-screen bg-[#FAF7F2] pb-24 sm:pb-8">
      {/* Top Bar */}
      <header className="border-b border-stone-200 bg-white">
        <div className="mx-auto flex max-w-6xl flex-col gap-3 px-4 py-3.5 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between sm:gap-4 sm:px-6 sm:py-4">
          <div className="flex items-start gap-3 sm:items-center sm:gap-4">
            <Link
              to="/"
              className="inline-flex min-h-[38px] shrink-0 items-center gap-1.5 rounded-xl border border-stone-200 px-3 py-1.5 text-xs font-semibold text-stone-700 hover:bg-stone-50"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              Events
            </Link>
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="font-display truncate text-xl font-bold text-[#1E2421] sm:text-2xl">{event.name}</h1>
                <EventStatusBadge status={event.status} />
              </div>
              <div className="mt-0.5 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-stone-500">
                <span className="inline-flex items-center gap-1">
                  <Calendar className="h-3.5 w-3.5" /> {event.eventDate}
                </span>
                {event.description && <span className="line-clamp-1">{event.description}</span>}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                setEvName(event.name);
                setEvDesc(event.description);
                setEvDate(event.eventDate);
                setEditingEvent(true);
              }}
              className="inline-flex min-h-[38px] flex-1 items-center justify-center gap-1.5 rounded-xl border border-stone-200 px-3 py-2 text-xs font-semibold text-stone-700 hover:bg-stone-50 sm:flex-none"
            >
              <Edit3 className="h-3.5 w-3.5" />
              Edit Event
            </button>
            <button
              type="button"
              onClick={loadAll}
              className="inline-flex min-h-[38px] flex-1 items-center justify-center gap-1.5 rounded-xl border border-stone-200 px-3 py-2 text-xs font-semibold text-stone-700 hover:bg-stone-50 sm:flex-none"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Refresh
            </button>
          </div>
        </div>

        {/* Desktop Navigation Tabs */}
        <div className="mx-auto hidden max-w-6xl gap-6 overflow-x-auto px-6 text-sm font-semibold sm:flex no-scrollbar">
          <button
            type="button"
            onClick={() => setTab('participants')}
            className={`inline-flex shrink-0 items-center gap-2 border-b-2 py-3 transition ${
              tab === 'participants'
                ? 'border-[#1B4332] text-[#1B4332]'
                : 'border-transparent text-stone-500 hover:text-stone-800'
            }`}
          >
            <Users className="h-4 w-4" />
            Participants & Progress ({participants.length})
          </button>
          <button
            type="button"
            onClick={() => setTab('checklists')}
            className={`inline-flex shrink-0 items-center gap-2 border-b-2 py-3 transition ${
              tab === 'checklists'
                ? 'border-[#1B4332] text-[#1B4332]'
                : 'border-transparent text-stone-500 hover:text-stone-800'
            }`}
          >
            <ClipboardList className="h-4 w-4" />
            Compiled Checklists ({validation?.submittedCount ?? 0}/{participants.length})
          </button>
          <button
            type="button"
            onClick={() => setTab('distribution')}
            className={`inline-flex shrink-0 items-center gap-2 border-b-2 py-3 transition ${
              tab === 'distribution'
                ? 'border-[#1B4332] text-[#1B4332]'
                : 'border-transparent text-stone-500 hover:text-stone-800'
            }`}
          >
            <Shuffle className="h-4 w-4" />
            Random Distribution & Assignments
          </button>
        </div>
      </header>

      <main className="mx-auto max-w-6xl space-y-5 px-4 py-5 sm:space-y-6 sm:px-6 sm:py-8">
        {banner && (
          <div className="flex items-center justify-between rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs font-medium text-emerald-900">
            <span>{banner}</span>
            <button type="button" onClick={() => setBanner('')} className="underline">
              Dismiss
            </button>
          </div>
        )}

        {error && (
          <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs font-medium text-red-800">
            {error}
          </div>
        )}

        {/* TAB 1: PARTICIPANTS */}
        {tab === 'participants' && (
          <div className="grid gap-6 lg:grid-cols-12">
            {/* Add Participant Form */}
            <div className="lg:col-span-4">
              <div className="rounded-2xl border border-stone-200 bg-white p-6 shadow-xs">
                <div className="mb-4 flex items-center gap-2">
                  <UserPlus className="h-5 w-5 text-[#1B4332]" />
                  <h2 className="font-display text-lg font-bold">Register Participant</h2>
                </div>

                {isDistributed ? (
                  <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-xs text-amber-900">
                    <p className="flex items-center gap-1.5 font-semibold">
                      <Lock className="h-3.5 w-3.5" /> Roster Locked After Distribution
                    </p>
                    <p className="mt-1 leading-relaxed text-amber-800">
                      Participants cannot be added, edited, or removed while assignments are active.
                      If you need to modify the roster, unlock distribution in the Distribution tab.
                    </p>
                  </div>
                ) : (
                  <form onSubmit={handleAddParticipant} className="space-y-3.5">
                    <div>
                      <label className="mb-1 block text-xs font-semibold text-stone-700">
                        Participant Name *
                      </label>
                      <input
                        type="text"
                        value={pName}
                        onChange={(e) => setPName(e.target.value)}
                        placeholder="Maria Santos"
                        className="min-h-[42px] w-full rounded-xl border border-stone-300 px-3 py-2 text-base focus:border-[#1B4332] focus:outline-none sm:text-sm"
                        required
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-xs font-semibold text-stone-700">
                        Email (optional)
                      </label>
                      <input
                        type="email"
                        value={pEmail}
                        onChange={(e) => setPEmail(e.target.value)}
                        placeholder="maria@example.com"
                        className="min-h-[42px] w-full rounded-xl border border-stone-300 px-3 py-2 text-base focus:border-[#1B4332] focus:outline-none sm:text-sm"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-xs font-semibold text-stone-700">
                        Team / Department (optional)
                      </label>
                      <input
                        type="text"
                        value={pGroup}
                        onChange={(e) => setPGroup(e.target.value)}
                        placeholder="Design Team"
                        className="min-h-[42px] w-full rounded-xl border border-stone-300 px-3 py-2 text-base focus:border-[#1B4332] focus:outline-none sm:text-sm"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-xs font-semibold text-stone-700">
                        Organizer Notes (optional)
                      </label>
                      <input
                        type="text"
                        value={pNotes}
                        onChange={(e) => setPNotes(e.target.value)}
                        placeholder="Internal note"
                        className="min-h-[42px] w-full rounded-xl border border-stone-300 px-3 py-2 text-base focus:border-[#1B4332] focus:outline-none sm:text-sm"
                      />
                    </div>

                    {pError && (
                      <p className="rounded-lg bg-red-50 px-3 py-2 text-xs text-red-700">
                        {pError}
                      </p>
                    )}

                    <button
                      type="submit"
                      disabled={pSaving}
                      className="min-h-[44px] w-full rounded-xl bg-[#1B4332] px-4 py-2.5 text-xs font-semibold text-white transition hover:bg-[#143326] disabled:opacity-60"
                    >
                      {pSaving ? 'Adding...' : 'Add Participant & Generate Link'}
                    </button>
                  </form>
                )}
              </div>
            </div>

            {/* Participant Roster & Status Table */}
            <div className="lg:col-span-8">
              <div className="rounded-2xl border border-stone-200 bg-white p-6 shadow-xs">
                <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h2 className="font-display text-lg font-bold">
                      Registered Participants ({participants.length})
                    </h2>
                    <p className="text-xs text-stone-500">
                      Share each participant's private link or access code so they can submit their checklist.
                    </p>
                  </div>

                  <select
                    value={statusFilter}
                    onChange={(e) => setStatusFilter(e.target.value as typeof statusFilter)}
                    className="rounded-xl border border-stone-200 bg-stone-50 px-3 py-1.5 text-xs font-semibold text-stone-700"
                  >
                    <option value="all">All Statuses</option>
                    <option value="submitted">Submitted Only</option>
                    <option value="draft">Draft Saved</option>
                    <option value="not_started">Not Started</option>
                  </select>
                </div>

                {filteredParticipants.length === 0 ? (
                  <div className="rounded-xl border border-dashed border-stone-200 p-8 text-center text-xs text-stone-500">
                    No participants match the current filter.
                  </div>
                ) : (
                  <div className="divide-y divide-stone-100">
                    {filteredParticipants.map((p) => (
                      <div
                        key={p.id}
                        className="flex flex-col justify-between gap-3 py-4 sm:flex-row sm:items-center"
                      >
                        <div className="space-y-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-semibold text-stone-900">{p.name}</span>
                            <SubmissionBadge status={p.submissionStatus} />
                            {p.departmentOrGroup && (
                              <span className="rounded-md bg-stone-100 px-2 py-0.5 text-[11px] font-medium text-stone-600">
                                {p.departmentOrGroup}
                              </span>
                            )}
                          </div>
                          <div className="flex flex-wrap items-center gap-3 text-xs text-stone-500">
                            {p.email && <span>{p.email}</span>}
                            <span className="font-mono text-[11px] text-stone-600">
                              Code: <strong>{p.accessCode}</strong>
                            </span>
                            {p.hasPin && (
                              <span className="inline-flex items-center gap-1 text-[11px] text-[#1B4332]">
                                <Lock className="h-3 w-3" /> PIN Protected
                              </span>
                            )}
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center gap-2">
                          <button
                            type="button"
                            onClick={() => copyPortalLink(p)}
                            className="inline-flex min-h-[38px] flex-1 items-center justify-center gap-1.5 rounded-lg border border-stone-200 px-2.5 py-1.5 text-xs font-semibold text-stone-700 hover:bg-stone-50 sm:flex-none"
                          >
                            {copiedId === p.id ? (
                              <>
                                <Check className="h-3.5 w-3.5 text-emerald-600" />
                                Copied Link
                              </>
                            ) : (
                              <>
                                <Copy className="h-3.5 w-3.5" />
                                Copy Link
                              </>
                            )}
                          </button>

                          <Link
                            to={`/p/${p.accessToken}`}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex min-h-[38px] flex-1 items-center justify-center rounded-lg border border-stone-200 px-2.5 py-1.5 text-xs font-semibold text-stone-700 hover:bg-stone-50 sm:flex-none"
                          >
                            Open Portal
                          </Link>

                          {!isDistributed && (
                            <>
                              <button
                                type="button"
                                onClick={() => openEditParticipant(p)}
                                title="Edit participant"
                                className="rounded-lg p-1.5 text-stone-500 hover:bg-stone-100 hover:text-stone-800"
                              >
                                <Edit3 className="h-4 w-4" />
                              </button>
                              <button
                                type="button"
                                onClick={() => handleDeleteParticipant(p)}
                                title="Remove participant"
                                className="rounded-lg p-1.5 text-stone-400 hover:bg-red-50 hover:text-red-700"
                              >
                                <Trash2 className="h-4 w-4" />
                              </button>
                            </>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>
        )}

        {/* TAB 2: COMPILED CHECKLISTS */}
        {tab === 'checklists' && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-stone-200 bg-white px-6 py-4">
              <div>
                <h2 className="font-display text-lg font-bold">Compiled Event Checklists</h2>
                <p className="text-xs text-stone-500">
                  Review submitted gift preferences, desired items, and dislikes before running distribution.
                </p>
              </div>
              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value as typeof statusFilter)}
                className="rounded-xl border border-stone-200 bg-stone-50 px-3 py-1.5 text-xs font-semibold text-stone-700"
              >
                <option value="all">All ({checklists.length})</option>
                <option value="submitted">Submitted</option>
                <option value="draft">Draft</option>
                <option value="not_started">Not Started</option>
              </select>
            </div>

            {filteredChecklists.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-stone-300 bg-white p-10 text-center text-sm text-stone-500">
                No checklists to display yet.
              </div>
            ) : (
              <div className="grid gap-5 md:grid-cols-2">
                {filteredChecklists.map((cl) => (
                  <div
                    key={cl.id}
                    className="rounded-2xl border border-stone-200 bg-white p-6 shadow-xs"
                  >
                    <div className="mb-4 flex items-start justify-between gap-3 border-b border-stone-100 pb-3">
                      <div>
                        <h3 className="font-display text-lg font-bold text-[#1E2421]">
                          {cl.displayName || cl.participantName}
                        </h3>
                        <p className="text-xs text-stone-500">
                          Owner: {cl.participantName}
                          {cl.departmentOrGroup ? ` • ${cl.departmentOrGroup}` : ''}
                        </p>
                      </div>
                      <SubmissionBadge status={cl.submissionStatus} />
                    </div>

                    {cl.submissionStatus === 'not_started' ? (
                      <p className="text-xs italic text-stone-400">
                        Participant has not started filling out their checklist yet.
                      </p>
                    ) : (
                      <div className="space-y-3 text-xs">
                        {cl.giftPreferences && (
                          <div>
                            <p className="font-semibold text-stone-700">Gift Preferences</p>
                            <p className="mt-0.5 text-stone-600">{cl.giftPreferences}</p>
                          </div>
                        )}

                        {cl.items.length > 0 && (
                          <div>
                            <p className="font-semibold text-stone-700">Desired Items</p>
                            <ul className="mt-1 space-y-1.5">
                              {cl.items.map((item, idx) => (
                                <li
                                  key={item.id ?? idx}
                                  className="flex items-start justify-between gap-2 rounded-lg bg-stone-50 px-3 py-2"
                                >
                                  <div>
                                    <span className="font-medium text-stone-900">{item.title}</span>
                                    {item.notes && (
                                      <p className="text-[11px] text-stone-500">{item.notes}</p>
                                    )}
                                  </div>
                                  <span className="shrink-0 rounded bg-white px-2 py-0.5 text-[10px] font-semibold uppercase text-stone-600 ring-1 ring-stone-200">
                                    {item.priority.replaceAll('_', ' ')}
                                  </span>
                                </li>
                              ))}
                            </ul>
                          </div>
                        )}

                        {cl.specificSuggestions && (
                          <div>
                            <p className="font-semibold text-stone-700">Specific Gift Suggestions</p>
                            <p className="mt-0.5 text-stone-600">{cl.specificSuggestions}</p>
                          </div>
                        )}

                        {cl.dislikes && (
                          <div>
                            <p className="font-semibold text-[#B23A2E]">Things Not Wanted</p>
                            <p className="mt-0.5 text-stone-600">{cl.dislikes}</p>
                          </div>
                        )}

                        {cl.additionalNotes && (
                          <div>
                            <p className="font-semibold text-stone-700">Additional Notes</p>
                            <p className="mt-0.5 text-stone-600">{cl.additionalNotes}</p>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* TAB 3: DISTRIBUTION & ASSIGNMENTS */}
        {tab === 'distribution' && validation && (
          <div className="space-y-6">
            {/* Validation Gate Card */}
            <div className="rounded-2xl border border-stone-200 bg-white p-6 shadow-xs">
              <div className="flex flex-col justify-between gap-4 border-b border-stone-100 pb-5 sm:flex-row sm:items-center">
                <div>
                  <h2 className="font-display text-xl font-bold">Distribution Readiness & Controls</h2>
                  <p className="mt-1 text-xs text-stone-500">
                    Random distribution generates a verified derangement where every participant receives exactly one other participant's checklist.
                  </p>
                </div>

                {!isDistributed ? (
                  <button
                    type="button"
                    disabled={!validation.canDistribute || distributing}
                    onClick={() => handleDistribute(false)}
                    className="inline-flex items-center gap-2 rounded-xl bg-[#1B4332] px-5 py-3 text-sm font-semibold text-white shadow-xs transition hover:bg-[#143326] disabled:cursor-not-allowed disabled:bg-stone-300"
                  >
                    <Shuffle className="h-4 w-4" />
                    {distributing ? 'Distributing...' : 'Distribute Checklists Randomly'}
                  </button>
                ) : (
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setDistError('');
                        setShowUnlockModal(true);
                      }}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-stone-300 px-3.5 py-2.5 text-xs font-semibold text-stone-700 hover:bg-stone-50"
                    >
                      <Unlock className="h-3.5 w-3.5" />
                      Unlock Roster
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setDistError('');
                        setShowRedistributeModal(true);
                      }}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-[#B23A2E] px-4 py-2.5 text-xs font-semibold text-white hover:bg-[#992F24]"
                    >
                      <RefreshCw className="h-3.5 w-3.5" />
                      Redistribute (Confirm Required)
                    </button>
                  </div>
                )}
              </div>

              <div className="mt-5 grid gap-3 sm:grid-cols-3">
                <div className="flex items-center gap-3 rounded-xl border border-stone-200 p-3.5">
                  {validation.hasEnoughParticipants ? (
                    <CheckCircle2 className="h-5 w-5 shrink-0 text-emerald-600" />
                  ) : (
                    <XCircle className="h-5 w-5 shrink-0 text-red-600" />
                  )}
                  <div className="text-xs">
                    <p className="font-semibold text-stone-900">Minimum Participants (2+)</p>
                    <p className="text-stone-500">{validation.totalParticipants} registered</p>
                  </div>
                </div>

                <div className="flex items-center gap-3 rounded-xl border border-stone-200 p-3.5">
                  {validation.allHaveChecklists ? (
                    <CheckCircle2 className="h-5 w-5 shrink-0 text-emerald-600" />
                  ) : (
                    <XCircle className="h-5 w-5 shrink-0 text-red-600" />
                  )}
                  <div className="text-xs">
                    <p className="font-semibold text-stone-900">Checklists Present</p>
                    <p className="text-stone-500">All participants mapped</p>
                  </div>
                </div>

                <div className="flex items-center gap-3 rounded-xl border border-stone-200 p-3.5">
                  {validation.allSubmitted ? (
                    <CheckCircle2 className="h-5 w-5 shrink-0 text-emerald-600" />
                  ) : (
                    <XCircle className="h-5 w-5 shrink-0 text-amber-600" />
                  )}
                  <div className="text-xs">
                    <p className="font-semibold text-stone-900">All Checklists Submitted</p>
                    <p className="text-stone-500">
                      {validation.submittedCount} of {validation.totalParticipants} submitted
                    </p>
                  </div>
                </div>
              </div>

              {validation.blockers.length > 0 && (
                <div className="mt-4 rounded-xl border border-amber-200 bg-amber-50 p-4 text-xs text-amber-900">
                  <p className="flex items-center gap-1.5 font-semibold">
                    <AlertTriangle className="h-4 w-4 text-amber-700" />
                    Distribution Blocked Until Completed:
                  </p>
                  <ul className="mt-1.5 list-disc space-y-1 pl-5">
                    {validation.blockers.map((b, i) => (
                      <li key={i}>{b}</li>
                    ))}
                  </ul>
                </div>
              )}

              {distError && (
                <div className="mt-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-800">
                  {distError}
                </div>
              )}
            </div>

            {/* Organizer-only Assignment Records */}
            <div className="rounded-2xl border border-stone-200 bg-white p-6 shadow-xs">
              <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="font-display text-lg font-bold">
                    Organizer-Only Assignment Records
                  </h2>
                  <p className="text-xs text-stone-500">
                    Confidential master list. Participants cannot access this table.
                    {event.distributedAt &&
                      ` • Round #${event.distributionRound} • Distributed ${new Date(event.distributedAt).toLocaleString()}`}
                  </p>
                </div>

                {assignments.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setShowAssignments((v) => !v)}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-stone-200 px-3 py-1.5 text-xs font-semibold text-stone-700 hover:bg-stone-50"
                  >
                    {showAssignments ? (
                      <>
                        <EyeOff className="h-3.5 w-3.5" /> Hide Matches
                      </>
                    ) : (
                      <>
                        <Eye className="h-3.5 w-3.5" /> Reveal Matches
                      </>
                    )}
                  </button>
                )}
              </div>

              {assignments.length === 0 ? (
                <div className="rounded-xl border border-dashed border-stone-200 p-8 text-center text-xs text-stone-500">
                  No assignments generated yet. Complete all checklist submissions and run random distribution above.
                </div>
              ) : !showAssignments ? (
                <div className="rounded-xl bg-stone-50 p-6 text-center text-xs text-stone-600">
                  Assignment details are hidden for privacy. Click "Reveal Matches" to view.
                </div>
              ) : (
                <>
                  {/* Mobile Card View */}
                  <div className="space-y-3 md:hidden">
                    {assignments.map((a) => (
                      <div
                        key={a.id}
                        className="rounded-xl border border-stone-200 bg-stone-50/70 p-4 text-xs"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <p className="text-[11px] font-semibold uppercase tracking-wide text-stone-400">
                              Recipient (Buyer)
                            </p>
                            <p className="mt-0.5 text-sm font-bold text-stone-900">
                              {a.recipient.name}
                            </p>
                            {a.recipient.departmentOrGroup && (
                              <p className="text-[11px] text-stone-500">
                                {a.recipient.departmentOrGroup}
                              </p>
                            )}
                          </div>
                          <span className="rounded-md bg-white px-2 py-0.5 text-[11px] font-semibold text-stone-600 ring-1 ring-stone-200">
                            Round #{a.distributionRound}
                          </span>
                        </div>

                        <div className="mt-3 rounded-lg bg-[#1B4332]/10 px-3 py-2">
                          <p className="text-[10px] font-semibold uppercase tracking-wide text-[#1B4332]/80">
                            Assigned Checklist
                          </p>
                          <p className="mt-0.5 font-semibold text-[#1B4332]">
                            {a.assignedChecklist.ownerName}'s Checklist
                          </p>
                        </div>

                        <p className="mt-2.5 text-[11px] text-stone-500">
                          Distributed: {new Date(a.distributionDate).toLocaleString()}
                        </p>
                      </div>
                    ))}
                  </div>

                  {/* Desktop Table View */}
                  <div className="hidden overflow-x-auto md:block">
                    <table className="w-full text-left text-xs">
                      <thead>
                        <tr className="border-b border-stone-200 text-stone-500">
                          <th className="py-2.5 pr-4 font-semibold">Recipient (Buyer)</th>
                          <th className="py-2.5 pr-4 font-semibold">Assigned Checklist (Gift For)</th>
                          <th className="py-2.5 pr-4 font-semibold">Round</th>
                          <th className="py-2.5 font-semibold">Distribution Date</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-stone-100">
                        {assignments.map((a) => (
                          <tr key={a.id}>
                            <td className="py-3 pr-4 font-semibold text-stone-900">
                              {a.recipient.name}
                              {a.recipient.departmentOrGroup && (
                                <span className="ml-2 font-normal text-stone-500">
                                  ({a.recipient.departmentOrGroup})
                                </span>
                              )}
                            </td>
                            <td className="py-3 pr-4">
                              <span className="inline-flex items-center rounded-lg bg-[#1B4332]/10 px-2.5 py-1 font-semibold text-[#1B4332]">
                                {a.assignedChecklist.ownerName}'s Checklist
                              </span>
                            </td>
                            <td className="py-3 pr-4 text-stone-600">#{a.distributionRound}</td>
                            <td className="py-3 text-stone-500">
                              {new Date(a.distributionDate).toLocaleString()}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </>
              )}
            </div>
          </div>
        )}
      </main>

      {/* Mobile Sticky Bottom Tab Navigation */}
      <nav
        aria-label="Event Sections"
        className="fixed inset-x-0 bottom-0 z-40 grid grid-cols-3 border-t border-stone-200 bg-white/95 backdrop-blur pb-safe sm:hidden"
      >
        <button
          type="button"
          onClick={() => setTab('participants')}
          className={`flex flex-col items-center justify-center gap-1 py-2.5 text-[11px] font-semibold transition ${
            tab === 'participants' ? 'text-[#1B4332]' : 'text-stone-500'
          }`}
        >
          <Users className="h-4 w-4" />
          <span>People ({participants.length})</span>
        </button>
        <button
          type="button"
          onClick={() => setTab('checklists')}
          className={`flex flex-col items-center justify-center gap-1 py-2.5 text-[11px] font-semibold transition ${
            tab === 'checklists' ? 'text-[#1B4332]' : 'text-stone-500'
          }`}
        >
          <ClipboardList className="h-4 w-4" />
          <span>Lists ({validation?.submittedCount ?? 0}/{participants.length})</span>
        </button>
        <button
          type="button"
          onClick={() => setTab('distribution')}
          className={`flex flex-col items-center justify-center gap-1 py-2.5 text-[11px] font-semibold transition ${
            tab === 'distribution' ? 'text-[#1B4332]' : 'text-stone-500'
          }`}
        >
          <Shuffle className="h-4 w-4" />
          <span>Distribute</span>
        </button>
      </nav>

      {/* Edit Participant Modal */}
      {editingParticipant && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 p-0 sm:items-center sm:p-4">
          <div className="max-h-[90dvh] w-full max-w-md overflow-y-auto rounded-t-3xl bg-white p-6 pb-safe shadow-xl sm:rounded-2xl">
            <h3 className="font-display text-lg font-bold">Edit Participant</h3>
            <form onSubmit={handleUpdateParticipant} className="mt-4 space-y-3">
              <div>
                <label className="mb-1 block text-xs font-semibold text-stone-700">Name</label>
                <input
                  type="text"
                  value={editName}
                  onChange={(e) => setEditName(e.target.value)}
                  className="min-h-[42px] w-full rounded-xl border border-stone-300 px-3 py-2 text-base sm:text-sm"
                  required
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-stone-700">Email</label>
                <input
                  type="email"
                  value={editEmail}
                  onChange={(e) => setEditEmail(e.target.value)}
                  className="min-h-[42px] w-full rounded-xl border border-stone-300 px-3 py-2 text-base sm:text-sm"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-stone-700">Team / Group</label>
                <input
                  type="text"
                  value={editGroup}
                  onChange={(e) => setEditGroup(e.target.value)}
                  className="min-h-[42px] w-full rounded-xl border border-stone-300 px-3 py-2 text-base sm:text-sm"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-stone-700">Notes</label>
                <input
                  type="text"
                  value={editNotes}
                  onChange={(e) => setEditNotes(e.target.value)}
                  className="min-h-[42px] w-full rounded-xl border border-stone-300 px-3 py-2 text-base sm:text-sm"
                />
              </div>
              <div className="flex flex-col-reverse gap-2 pt-2 sm:flex-row sm:justify-end">
                <button
                  type="button"
                  onClick={() => setEditingParticipant(null)}
                  className="min-h-[44px] rounded-xl border border-stone-200 px-4 py-2 text-xs font-semibold text-stone-700"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="min-h-[44px] rounded-xl bg-[#1B4332] px-4 py-2 text-xs font-semibold text-white"
                >
                  Save Changes
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Edit Event Modal */}
      {editingEvent && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 p-0 sm:items-center sm:p-4">
          <div className="max-h-[90dvh] w-full max-w-md overflow-y-auto rounded-t-3xl bg-white p-6 pb-safe shadow-xl sm:rounded-2xl">
            <h3 className="font-display text-lg font-bold">Edit Event Details</h3>
            <form onSubmit={handleUpdateEvent} className="mt-4 space-y-3">
              <div>
                <label className="mb-1 block text-xs font-semibold text-stone-700">Event Name</label>
                <input
                  type="text"
                  value={evName}
                  onChange={(e) => setEvName(e.target.value)}
                  className="min-h-[42px] w-full rounded-xl border border-stone-300 px-3 py-2 text-base sm:text-sm"
                  required
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-stone-700">Event Date</label>
                <input
                  type="date"
                  value={evDate}
                  onChange={(e) => setEvDate(e.target.value)}
                  className="min-h-[42px] w-full rounded-xl border border-stone-300 px-3 py-2 text-base sm:text-sm"
                  required
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-stone-700">Description</label>
                <textarea
                  value={evDesc}
                  onChange={(e) => setEvDesc(e.target.value)}
                  rows={3}
                  className="w-full rounded-xl border border-stone-300 px-3 py-2 text-base sm:text-sm"
                />
              </div>
              <div className="flex flex-col-reverse gap-2 pt-2 sm:flex-row sm:justify-end">
                <button
                  type="button"
                  onClick={() => setEditingEvent(false)}
                  className="min-h-[44px] rounded-xl border border-stone-200 px-4 py-2 text-xs font-semibold text-stone-700"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="min-h-[44px] rounded-xl bg-[#1B4332] px-4 py-2 text-xs font-semibold text-white"
                >
                  Save Event
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Confirm Redistribution Modal */}
      {showRedistributeModal && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 p-0 sm:items-center sm:p-4">
          <div className="max-h-[90dvh] w-full max-w-md overflow-y-auto rounded-t-3xl bg-white p-6 pb-safe shadow-xl sm:rounded-2xl">
            <h3 className="font-display text-lg font-bold text-[#B23A2E]">
              Confirm Redistribution
            </h3>
            <p className="mt-2 text-xs leading-relaxed text-stone-600">
              Redistributing will <strong>completely replace</strong> all existing assignments for
              this event with a fresh random derangement. Participants who already viewed their
              match will receive a new match.
            </p>
            <div className="mt-4">
              <label className="mb-1 block text-xs font-semibold text-stone-700">
                Type <span className="font-mono text-[#B23A2E]">REDISTRIBUTE</span> to confirm:
              </label>
              <input
                type="text"
                value={redistributeConfirmText}
                onChange={(e) => setRedistributeConfirmText(e.target.value)}
                placeholder="REDISTRIBUTE"
                className="min-h-[42px] w-full rounded-xl border border-stone-300 px-3 py-2 font-mono text-base uppercase sm:text-sm"
              />
            </div>
            {distError && <p className="mt-2 text-xs text-red-700">{distError}</p>}
            <div className="mt-5 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
              <button
                type="button"
                onClick={() => {
                  setShowRedistributeModal(false);
                  setRedistributeConfirmText('');
                }}
                className="min-h-[44px] rounded-xl border border-stone-200 px-4 py-2 text-xs font-semibold text-stone-700"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={
                  distributing || redistributeConfirmText.trim().toUpperCase() !== 'REDISTRIBUTE'
                }
                onClick={() => handleDistribute(true)}
                className="min-h-[44px] rounded-xl bg-[#B23A2E] px-4 py-2 text-xs font-semibold text-white disabled:opacity-50"
              >
                {distributing ? 'Redistributing...' : 'Replace Assignments'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Unlock Roster Modal */}
      {showUnlockModal && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 p-0 sm:items-center sm:p-4">
          <div className="max-h-[90dvh] w-full max-w-md overflow-y-auto rounded-t-3xl bg-white p-6 pb-safe shadow-xl sm:rounded-2xl">
            <h3 className="font-display text-lg font-bold">Unlock Roster & Checklists</h3>
            <p className="mt-2 text-xs leading-relaxed text-stone-600">
              Unlocking clears current assignments and reopens participant registration and checklist editing.
            </p>
            <form onSubmit={handleUnlockDistribution} className="mt-4 space-y-4">
              <div>
                <label className="mb-1 block text-xs font-semibold text-stone-700">
                  Type <span className="font-mono">UNLOCK</span> to confirm:
                </label>
                <input
                  type="text"
                  value={unlockText}
                  onChange={(e) => setUnlockText(e.target.value)}
                  placeholder="UNLOCK"
                  className="min-h-[42px] w-full rounded-xl border border-stone-300 px-3 py-2 font-mono text-base uppercase sm:text-sm"
                />
              </div>
              {distError && <p className="text-xs text-red-700">{distError}</p>}
              <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
                <button
                  type="button"
                  onClick={() => {
                    setShowUnlockModal(false);
                    setUnlockText('');
                  }}
                  className="min-h-[44px] rounded-xl border border-stone-200 px-4 py-2 text-xs font-semibold text-stone-700"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={unlockText.trim().toUpperCase() !== 'UNLOCK'}
                  className="min-h-[44px] rounded-xl bg-stone-900 px-4 py-2 text-xs font-semibold text-white disabled:opacity-50"
                >
                  Unlock Event
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
