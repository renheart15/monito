import crypto from 'node:crypto';
import { runInTransaction } from '../db/database.js';

export class DistributionError extends Error {
  constructor(message, statusCode = 400, details = {}) {
    super(message);
    this.name = 'DistributionError';
    this.statusCode = statusCode;
    this.details = details;
  }
}

/**
 * Generates a uniformly random derangement over `items` using Fisher-Yates
 * rejection sampling powered by crypto.randomInt.
 * Falls back to Sattolo's algorithm if rejection sampling exceeds maxAttempts.
 */
export function generateDerangement(items, maxAttempts = 1000) {
  const n = items.length;
  if (n < 2) {
    throw new DistributionError('At least 2 participants are required to generate a valid derangement.', 400);
  }

  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    const shuffled = items.slice();
    let isDerangement = true;

    for (let i = n - 1; i > 0; i--) {
      const j = crypto.randomInt(i + 1);
      const tmp = shuffled[i];
      shuffled[i] = shuffled[j];
      shuffled[j] = tmp;
    }

    for (let i = 0; i < n; i++) {
      if (shuffled[i].participantId === items[i].participantId) {
        isDerangement = false;
        break;
      }
    }

    if (isDerangement) {
      return shuffled;
    }
  }

  // Fallback: Sattolo's algorithm guarantees a single n-cycle (zero fixed points)
  const sattolo = items.slice();
  for (let i = n - 1; i > 0; i--) {
    const j = crypto.randomInt(i); // strictly 0 <= j < i
    const tmp = sattolo[i];
    sattolo[i] = sattolo[j];
    sattolo[j] = tmp;
  }
  return sattolo;
}

/**
 * Verifies every mathematical and domain invariant on generated assignment pairs.
 */
export function verifyAssignments(eventId, participants, pairs) {
  if (pairs.length !== participants.length) {
    throw new Error('Assignment count mismatch.');
  }

  const expectedParticipants = new Set(participants.map((p) => p.participantId));
  const seenRecipients = new Set();
  const seenChecklists = new Set();

  for (const pair of pairs) {
    if (pair.eventId !== eventId) {
      throw new Error('Cross-event assignment detected.');
    }
    if (!expectedParticipants.has(pair.recipientParticipantId)) {
      throw new Error('Unknown recipient participant in assignment.');
    }
    if (!expectedParticipants.has(pair.checklistOwnerParticipantId)) {
      throw new Error('Unknown checklist owner in assignment.');
    }
    if (pair.recipientParticipantId === pair.checklistOwnerParticipantId) {
      throw new Error('Self-assignment detected during verification.');
    }
    if (!pair.isSubmitted) {
      throw new Error('Unsubmitted checklist detected during verification.');
    }
    if (seenRecipients.has(pair.recipientParticipantId)) {
      throw new Error('Duplicate recipient assignment detected.');
    }
    if (seenChecklists.has(pair.assignedChecklistId)) {
      throw new Error('Duplicate checklist assignment detected.');
    }
    seenRecipients.add(pair.recipientParticipantId);
    seenChecklists.add(pair.assignedChecklistId);
  }

  if (seenRecipients.size !== participants.length || seenChecklists.size !== participants.length) {
    throw new Error('Not all participants or checklists were assigned.');
  }
}

export async function validateDistributionReadiness(db, eventId) {
  const event = await db.get('SELECT * FROM events WHERE id = ?', eventId);
  if (!event) {
    throw new DistributionError('Event not found.', 404);
  }

  const rows = await db.all(
    `
    SELECT
      p.id AS participant_id,
      p.name AS participant_name,
      p.email AS participant_email,
      c.id AS checklist_id,
      c.is_submitted AS checklist_is_submitted,
      ss.status AS submission_status
    FROM participants p
    LEFT JOIN checklists c ON c.participant_id = p.id AND c.event_id = p.event_id
    LEFT JOIN submission_statuses ss ON ss.participant_id = p.id AND ss.event_id = p.event_id
    WHERE p.event_id = ?
    ORDER BY p.id ASC
    `,
    eventId
  );

  const existingAssignments = await db.get(
    'SELECT COUNT(*) AS count FROM assignments WHERE event_id = ?',
    eventId
  );
  const existingCount = Number(existingAssignments?.count ?? 0);

  const missingChecklists = [];
  const pendingSubmissions = [];

  for (const row of rows) {
    if (!row.checklist_id) {
      missingChecklists.push({
        id: row.participant_id,
        name: row.participant_name,
        status: row.submission_status ?? 'not_started',
      });
    } else if (Number(row.checklist_is_submitted) !== 1 || row.submission_status !== 'submitted') {
      pendingSubmissions.push({
        id: row.participant_id,
        name: row.participant_name,
        status: row.submission_status ?? 'not_started',
      });
    }
  }

  const totalParticipants = rows.length;
  const submittedCount = totalParticipants - missingChecklists.length - pendingSubmissions.length;
  const hasEnoughParticipants = totalParticipants >= 2;
  const allHaveChecklists = missingChecklists.length === 0;
  const allSubmitted = pendingSubmissions.length === 0 && allHaveChecklists && totalParticipants > 0;
  const canDistribute = hasEnoughParticipants && allHaveChecklists && allSubmitted;

  const blockers = [];
  if (!hasEnoughParticipants) {
    blockers.push(`At least 2 participants are required (currently ${totalParticipants}).`);
  }
  if (missingChecklists.length > 0) {
    blockers.push(
      `Missing checklists for: ${missingChecklists.map((p) => p.name).join(', ')}.`
    );
  }
  if (pendingSubmissions.length > 0) {
    blockers.push(
      `Waiting for checklist submission from: ${pendingSubmissions.map((p) => p.name).join(', ')}.`
    );
  }

  return {
    eventId: event.id,
    eventStatus: event.status,
    alreadyDistributed: event.status === 'distributed' || existingCount > 0,
    distributionRound: event.distribution_round,
    distributedAt: event.distributed_at,
    totalParticipants,
    submittedCount,
    hasEnoughParticipants,
    allHaveChecklists,
    allSubmitted,
    canDistribute,
    blockers,
    pendingParticipants: [...missingChecklists, ...pendingSubmissions],
    participants: rows.map((r) => ({
      participantId: r.participant_id,
      participantName: r.participant_name,
      checklistId: r.checklist_id,
      isSubmitted: Number(r.checklist_is_submitted) === 1 && r.submission_status === 'submitted',
    })),
  };
}

export async function executeDistribution(
  db,
  eventId,
  { confirmRedistribute = false, confirmationText = '' } = {}
) {
  return runInTransaction(db, async (tx) => {
    const validation = await validateDistributionReadiness(tx, eventId);

    if (!validation.canDistribute) {
      throw new DistributionError(
        validation.blockers[0] || 'Distribution requirements are not met.',
        400,
        { validation }
      );
    }

    if (validation.alreadyDistributed) {
      if (!confirmRedistribute || String(confirmationText).trim().toUpperCase() !== 'REDISTRIBUTE') {
        throw new DistributionError(
          'This event has already been distributed. Explicit organizer confirmation ("REDISTRIBUTE") is required to replace existing assignments.',
          409,
          { code: 'REDISTRIBUTION_CONFIRMATION_REQUIRED', validation }
        );
      }
    }

    const recipients = validation.participants;
    const assignedChecklists = generateDerangement(recipients);

    const pairs = recipients.map((recipient, idx) => ({
      eventId,
      recipientParticipantId: recipient.participantId,
      recipientName: recipient.participantName,
      assignedChecklistId: assignedChecklists[idx].checklistId,
      checklistOwnerParticipantId: assignedChecklists[idx].participantId,
      checklistOwnerName: assignedChecklists[idx].participantName,
      isSubmitted: assignedChecklists[idx].isSubmitted,
    }));

    verifyAssignments(eventId, recipients, pairs);

    const nowIso = new Date().toISOString();
    const nextRound = (validation.distributionRound || 0) + 1;

    // Completely replace previous assignment set for this event
    await tx.run('DELETE FROM assignments WHERE event_id = ?', eventId);

    for (const pair of pairs) {
      await tx.run(
        `
        INSERT INTO assignments (
          event_id,
          recipient_participant_id,
          assigned_checklist_id,
          distribution_date,
          distribution_round
        ) VALUES (?, ?, ?, ?, ?)
        `,
        eventId,
        pair.recipientParticipantId,
        pair.assignedChecklistId,
        nowIso,
        nextRound
      );
    }

    await tx.run(
      `
      UPDATE events
      SET status = 'distributed',
          distributed_at = ?,
          distribution_round = ?,
          updated_at = ?
      WHERE id = ?
      `,
      nowIso,
      nextRound,
      nowIso,
      eventId
    );

    return {
      eventId,
      distributionDate: nowIso,
      distributionRound: nextRound,
      totalAssigned: pairs.length,
    };
  });
}
