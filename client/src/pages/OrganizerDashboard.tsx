import { useEffect, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { Calendar, Gift, LogOut, Plus, Trash2, Users } from 'lucide-react';
import { api, ApiError } from '../api';
import { EventStatusBadge } from '../components/StatusBadge';
import type { EventSummary, Organizer } from '../types';

interface OrganizerDashboardProps {
  organizer: Organizer;
  onLogout: () => void;
}

export function OrganizerDashboard({ organizer, onLogout }: OrganizerDashboardProps) {
  const [events, setEvents] = useState<EventSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [showCreate, setShowCreate] = useState(false);
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [eventDate, setEventDate] = useState('');
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState('');

  async function loadEvents() {
    setLoading(true);
    setError('');
    try {
      const res = await api.events.list();
      setEvents(res.events);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to load events.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadEvents();
  }, []);

  async function handleCreateEvent(e: FormEvent) {
    e.preventDefault();
    setCreateError('');
    setCreating(true);
    try {
      const res = await api.events.create({ name, description, eventDate });
      setEvents((prev) => [res.event, ...prev]);
      setName('');
      setDescription('');
      setEventDate('');
      setShowCreate(false);
    } catch (err) {
      setCreateError(err instanceof ApiError ? err.message : 'Failed to create event.');
    } finally {
      setCreating(false);
    }
  }

  async function handleDeleteEvent(eventId: number, eventName: string) {
    if (!window.confirm(`Delete "${eventName}" and all its participants, checklists, and assignments?`)) {
      return;
    }
    try {
      await api.events.delete(eventId);
      setEvents((prev) => prev.filter((ev) => ev.id !== eventId));
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to delete event.');
    }
  }

  return (
    <div className="min-h-screen bg-[#FAF7F2]">
      <header className="border-b border-stone-200 bg-white">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 py-3.5 sm:px-6 sm:py-4">
          <div className="flex min-w-0 items-center gap-2.5">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#1B4332] text-white">
              <Gift className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <span className="font-display text-lg font-bold text-[#1B4332]">Manito-Manita</span>
              <p className="truncate text-xs text-stone-500">Organizer • {organizer.name}</p>
            </div>
          </div>

          <button
            type="button"
            onClick={onLogout}
            className="inline-flex min-h-[40px] shrink-0 items-center gap-1.5 rounded-xl border border-stone-200 px-3 py-2 text-xs font-semibold text-stone-700 transition hover:bg-stone-50"
          >
            <LogOut className="h-3.5 w-3.5" />
            <span>Sign Out</span>
          </button>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-4 py-6 sm:px-6 sm:py-10">
        <div className="mb-6 flex flex-col justify-between gap-4 sm:mb-8 sm:flex-row sm:items-center">
          <div>
            <h1 className="font-display text-2xl font-bold text-[#1E2421] sm:text-3xl">Your Exchange Events</h1>
            <p className="mt-1 text-xs text-stone-600 sm:text-sm">
              Each event keeps its own isolated participants, wishlists, and random assignments.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setShowCreate(true)}
            className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl bg-[#1B4332] px-4 py-2.5 text-sm font-semibold text-white shadow-xs transition hover:bg-[#143326] sm:w-auto"
          >
            <Plus className="h-4 w-4" />
            Create Event
          </button>
        </div>

        {error && (
          <div className="mb-6 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
            {error}
          </div>
        )}

        {loading ? (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {[1, 2, 3].map((n) => (
              <div key={n} className="h-48 animate-pulse rounded-2xl border border-stone-200 bg-white p-6" />
            ))}
          </div>
        ) : events.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-stone-300 bg-white p-12 text-center">
            <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-[#1B4332]/10 text-[#1B4332]">
              <Gift className="h-6 w-6" />
            </div>
            <h2 className="font-display text-xl font-bold">No Manito-Manita events yet</h2>
            <p className="mx-auto mt-2 max-w-md text-sm text-stone-600">
              Create your first event to register participants, send out personal checklist links,
              and generate random assignments.
            </p>
            <button
              type="button"
              onClick={() => setShowCreate(true)}
              className="mt-5 inline-flex items-center gap-2 rounded-xl bg-[#1B4332] px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-[#143326]"
            >
              <Plus className="h-4 w-4" />
              Create First Event
            </button>
          </div>
        ) : (
          <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {events.map((ev) => {
              const pct =
                ev.participantCount > 0
                  ? Math.round((ev.submittedCount / ev.participantCount) * 100)
                  : 0;
              return (
                <div
                  key={ev.id}
                  className="flex flex-col justify-between rounded-2xl border border-stone-200 bg-white p-6 shadow-xs transition hover:border-stone-300"
                >
                  <div>
                    <div className="mb-3 flex items-start justify-between gap-2">
                      <EventStatusBadge status={ev.status} />
                      <button
                        type="button"
                        onClick={() => handleDeleteEvent(ev.id, ev.name)}
                        title="Delete event"
                        className="rounded-lg p-1.5 text-stone-400 transition hover:bg-red-50 hover:text-red-700"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                    <h2 className="font-display text-xl font-bold text-[#1E2421]">{ev.name}</h2>
                    {ev.description && (
                      <p className="mt-1.5 line-clamp-2 text-xs leading-relaxed text-stone-600">
                        {ev.description}
                      </p>
                    )}

                    <div className="mt-4 space-y-2 text-xs text-stone-600">
                      <div className="flex items-center gap-2">
                        <Calendar className="h-3.5 w-3.5 text-stone-400" />
                        <span>Exchange Date: {ev.eventDate}</span>
                      </div>
                      <div className="flex items-center gap-2">
                        <Users className="h-3.5 w-3.5 text-stone-400" />
                        <span>
                          {ev.submittedCount} / {ev.participantCount} checklists submitted
                        </span>
                      </div>
                    </div>

                    <div className="mt-3 h-2 w-full overflow-hidden rounded-full bg-stone-100">
                      <div
                        className="h-full rounded-full bg-[#1B4332] transition-all"
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  </div>

                  <Link
                    to={`/events/${ev.id}`}
                    className="mt-5 block w-full rounded-xl bg-stone-900 px-4 py-2.5 text-center text-xs font-semibold text-white transition hover:bg-stone-800"
                  >
                    Manage Event
                  </Link>
                </div>
              );
            })}
          </div>
        )}
      </main>

      {showCreate && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 p-0 backdrop-blur-xs sm:items-center sm:p-4">
          <div className="max-h-[90dvh] w-full max-w-md overflow-y-auto rounded-t-3xl bg-white p-6 pb-safe shadow-xl sm:rounded-2xl">
            <h2 className="font-display text-xl font-bold">Create Manito-Manita Event</h2>
            <p className="mt-1 text-xs text-stone-500">
              Set the event details before inviting participants.
            </p>

            <form onSubmit={handleCreateEvent} className="mt-5 space-y-4">
              <div>
                <label className="mb-1.5 block text-xs font-semibold text-stone-700">
                  Event Name
                </label>
                <input
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Holiday Gift Exchange 2026"
                  className="min-h-[44px] w-full rounded-xl border border-stone-300 px-3.5 py-2.5 text-base focus:border-[#1B4332] focus:outline-none sm:text-sm"
                  required
                />
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-semibold text-stone-700">
                  Event Date
                </label>
                <input
                  type="date"
                  value={eventDate}
                  onChange={(e) => setEventDate(e.target.value)}
                  className="min-h-[44px] w-full rounded-xl border border-stone-300 px-3.5 py-2.5 text-base focus:border-[#1B4332] focus:outline-none sm:text-sm"
                  required
                />
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-semibold text-stone-700">
                  Description & Budget Guidelines
                </label>
                <textarea
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  rows={3}
                  placeholder="Suggested gift budget: $25. Please submit your wishlist by Dec 18."
                  className="w-full rounded-xl border border-stone-300 px-3.5 py-2.5 text-base focus:border-[#1B4332] focus:outline-none sm:text-sm"
                />
              </div>

              {createError && (
                <div className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-800">
                  {createError}
                </div>
              )}

              <div className="flex flex-col-reverse gap-2 pt-2 sm:flex-row sm:justify-end">
                <button
                  type="button"
                  onClick={() => setShowCreate(false)}
                  className="min-h-[44px] rounded-xl border border-stone-200 px-4 py-2 text-xs font-semibold text-stone-700 hover:bg-stone-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={creating}
                  className="min-h-[44px] rounded-xl bg-[#1B4332] px-4 py-2 text-xs font-semibold text-white hover:bg-[#143326] disabled:opacity-60"
                >
                  {creating ? 'Creating...' : 'Create Event'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
