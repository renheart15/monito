import type { SubmissionStatus } from '../types';

export function SubmissionBadge({ status }: { status: SubmissionStatus }) {
  if (status === 'submitted') {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-semibold text-emerald-800 ring-1 ring-emerald-200">
        <span className="h-1.5 w-1.5 rounded-full bg-emerald-600" />
        Submitted
      </span>
    );
  }
  if (status === 'draft') {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-50 px-2.5 py-0.5 text-xs font-semibold text-amber-800 ring-1 ring-amber-200">
        <span className="h-1.5 w-1.5 rounded-full bg-amber-500" />
        Draft Saved
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full bg-stone-100 px-2.5 py-0.5 text-xs font-semibold text-stone-600 ring-1 ring-stone-200">
      <span className="h-1.5 w-1.5 rounded-full bg-stone-400" />
      Not Started
    </span>
  );
}

export function EventStatusBadge({ status }: { status: 'collecting' | 'distributed' }) {
  if (status === 'distributed') {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full bg-[#1B4332]/10 px-3 py-1 text-xs font-semibold text-[#1B4332] ring-1 ring-[#1B4332]/25">
        <span className="h-1.5 w-1.5 rounded-full bg-[#1B4332]" />
        Distributed
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full bg-[#B23A2E]/10 px-3 py-1 text-xs font-semibold text-[#B23A2E] ring-1 ring-[#B23A2E]/25">
      <span className="h-1.5 w-1.5 rounded-full bg-[#B23A2E]" />
      Collecting Checklists
    </span>
  );
}
