import type {
  CompiledChecklist,
  DistributionValidation,
  EventSummary,
  Organizer,
  OrganizerAssignment,
  ParticipantRecord,
  PortalResponse,
} from './types';

export class ApiError extends Error {
  status: number;
  data: Record<string, unknown>;

  constructor(message: string, status: number, data: Record<string, unknown> = {}) {
    super(message);
    this.status = status;
    this.data = data;
  }
}

async function request<T>(url: string, options: RequestInit = {}): Promise<T> {
  const headers = new Headers(options.headers);
  if (options.body && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  const res = await fetch(url, {
    ...options,
    headers,
    credentials: 'include',
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new ApiError(
      typeof data.error === 'string' ? data.error : `Request failed (${res.status})`,
      res.status,
      data
    );
  }
  return data as T;
}

export const api = {
  auth: {
    me: () => request<{ organizer: Organizer }>('/api/auth/me'),
    login: (payload: { email: string; password: string }) =>
      request<{ organizer: Organizer }>('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify(payload),
      }),
    register: (payload: { name: string; email: string; password: string }) =>
      request<{ organizer: Organizer }>('/api/auth/register', {
        method: 'POST',
        body: JSON.stringify(payload),
      }),
    logout: () =>
      request<{ ok: boolean }>('/api/auth/logout', { method: 'POST' }),
  },
  events: {
    list: () => request<{ events: EventSummary[] }>('/api/events'),
    create: (payload: { name: string; description: string; eventDate: string }) =>
      request<{ event: EventSummary }>('/api/events', {
        method: 'POST',
        body: JSON.stringify(payload),
      }),
    get: (eventId: number) =>
      request<{
        event: EventSummary;
        participants: ParticipantRecord[];
        validation: DistributionValidation;
      }>(`/api/events/${eventId}`),
    update: (
      eventId: number,
      payload: { name?: string; description?: string; eventDate?: string }
    ) =>
      request<{ event: EventSummary }>(`/api/events/${eventId}`, {
        method: 'PATCH',
        body: JSON.stringify(payload),
      }),
    delete: (eventId: number) =>
      request<{ ok: boolean }>(`/api/events/${eventId}`, { method: 'DELETE' }),
    addParticipant: (
      eventId: number,
      payload: { name: string; email: string; departmentOrGroup: string; notes: string }
    ) =>
      request<{ participant: ParticipantRecord }>(`/api/events/${eventId}/participants`, {
        method: 'POST',
        body: JSON.stringify(payload),
      }),
    updateParticipant: (
      eventId: number,
      participantId: number,
      payload: { name: string; email: string; departmentOrGroup: string; notes: string }
    ) =>
      request<{ participant: ParticipantRecord }>(
        `/api/events/${eventId}/participants/${participantId}`,
        {
          method: 'PATCH',
          body: JSON.stringify(payload),
        }
      ),
    deleteParticipant: (eventId: number, participantId: number) =>
      request<{ ok: boolean }>(`/api/events/${eventId}/participants/${participantId}`, {
        method: 'DELETE',
      }),
    getChecklists: (eventId: number) =>
      request<{ checklists: CompiledChecklist[] }>(`/api/events/${eventId}/checklists`),
    distribute: (
      eventId: number,
      payload: { confirmRedistribute?: boolean; confirmationText?: string } = {}
    ) =>
      request<{
        distribution: {
          eventId: number;
          distributionDate: string;
          distributionRound: number;
          totalAssigned: number;
        };
      }>(`/api/events/${eventId}/distribute`, {
        method: 'POST',
        body: JSON.stringify(payload),
      }),
    resetDistribution: (eventId: number, confirmationText: string) =>
      request<{ ok: boolean }>(`/api/events/${eventId}/distribution/reset`, {
        method: 'POST',
        body: JSON.stringify({ confirmationText }),
      }),
    getAssignments: (eventId: number) =>
      request<{
        eventStatus: string;
        distributedAt: string | null;
        distributionRound: number;
        assignments: OrganizerAssignment[];
      }>(`/api/events/${eventId}/assignments`),
  },
  portal: {
    lookup: (accessCode: string) =>
      request<{ token: string }>('/api/portal/lookup', {
        method: 'POST',
        body: JSON.stringify({ accessCode }),
      }),
    get: (token: string, pin?: string) =>
      request<PortalResponse>(`/api/portal/${token}`, {
        headers: pin ? { 'X-Participant-Pin': pin } : undefined,
      }),
    saveChecklist: (
      token: string,
      payload: {
        displayName: string;
        giftPreferences: string;
        specificSuggestions: string;
        dislikes: string;
        additionalNotes: string;
        items: Array<{
          title: string;
          category: 'desired_item' | 'specific_suggestion';
          notes: string;
          priority: 'must_have' | 'nice_to_have' | 'flexible';
        }>;
        submit: boolean;
      },
      pin?: string
    ) =>
      request<{ submissionStatus: string; checklist: PortalResponse['checklist'] }>(
        `/api/portal/${token}/checklist`,
        {
          method: 'PUT',
          headers: pin ? { 'X-Participant-Pin': pin } : undefined,
          body: JSON.stringify(payload),
        }
      ),
    setPin: (
      token: string,
      payload: { currentPin?: string; newPin: string },
      pin?: string
    ) =>
      request<{ hasPin: boolean }>(`/api/portal/${token}/pin`, {
        method: 'POST',
        headers: pin ? { 'X-Participant-Pin': pin } : undefined,
        body: JSON.stringify(payload),
      }),
  },
};
