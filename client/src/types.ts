export interface Organizer {
  id: number;
  name: string;
  email: string;
  createdAt: string;
}

export type SubmissionStatus = 'not_started' | 'draft' | 'submitted';

export interface EventSummary {
  id: number;
  name: string;
  description: string;
  eventDate: string;
  status: 'collecting' | 'distributed';
  distributedAt: string | null;
  distributionRound: number;
  participantCount: number;
  submittedCount: number;
  draftCount: number;
  notStartedCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface ParticipantRecord {
  id: number;
  name: string;
  email: string;
  departmentOrGroup: string;
  notes: string;
  accessToken: string;
  accessCode: string;
  hasPin: boolean;
  submissionStatus: SubmissionStatus;
  submittedAt: string | null;
  checklistId: number;
  createdAt: string;
  updatedAt: string;
}

export interface DistributionValidation {
  eventId: number;
  eventStatus: 'collecting' | 'distributed';
  alreadyDistributed: boolean;
  distributionRound: number;
  distributedAt: string | null;
  totalParticipants: number;
  submittedCount: number;
  hasEnoughParticipants: boolean;
  allHaveChecklists: boolean;
  allSubmitted: boolean;
  canDistribute: boolean;
  blockers: string[];
  pendingParticipants: Array<{
    id: number;
    name: string;
    status: SubmissionStatus;
  }>;
}

export interface ChecklistItem {
  id?: number;
  title: string;
  category: 'desired_item' | 'specific_suggestion';
  notes: string;
  priority: 'must_have' | 'nice_to_have' | 'flexible';
  sortOrder?: number;
}

export interface CompiledChecklist {
  id: number;
  participantId: number;
  participantName: string;
  participantEmail: string;
  departmentOrGroup: string;
  displayName: string;
  giftPreferences: string;
  specificSuggestions: string;
  dislikes: string;
  additionalNotes: string;
  isSubmitted: boolean;
  submissionStatus: SubmissionStatus;
  submittedAt: string | null;
  updatedAt: string;
  items: ChecklistItem[];
}

export interface OrganizerAssignment {
  id: number;
  distributionDate: string;
  distributionRound: number;
  recipient: {
    id: number;
    name: string;
    email: string;
    departmentOrGroup: string;
  };
  assignedChecklist: {
    id: number;
    displayName: string;
    ownerParticipantId: number;
    ownerName: string;
    ownerEmail: string;
  };
}

export interface PortalResponse {
  requiresPin: boolean;
  error?: string;
  eventName?: string;
  participantName?: string;
  event?: {
    id: number;
    name: string;
    description: string;
    eventDate: string;
    status: 'collecting' | 'distributed';
    distributedAt: string | null;
  };
  participant?: {
    name: string;
    email: string;
    departmentOrGroup: string;
    accessCode: string;
    hasPin: boolean;
  };
  submissionStatus?: SubmissionStatus;
  checklist?: {
    displayName: string;
    giftPreferences: string;
    specificSuggestions: string;
    dislikes: string;
    additionalNotes: string;
    isSubmitted: boolean;
    submittedAt: string | null;
    updatedAt: string;
    items: ChecklistItem[];
  };
  assignedChecklist?: {
    displayName: string;
    giftPreferences: string;
    specificSuggestions: string;
    dislikes: string;
    additionalNotes: string;
    items: ChecklistItem[];
    distributionDate: string;
    distributionRound: number;
  } | null;
}
