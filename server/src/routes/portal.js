import { Router } from 'express';
import { runInTransaction } from '../db/database.js';
import { hashSecret, verifySecret } from '../utils/crypto.js';

function normalizeAccessCode(raw) {
  const clean = String(raw ?? '')
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '');
  if (clean.length === 8) {
    return `${clean.slice(0, 4)}-${clean.slice(4)}`;
  }
  return String(raw ?? '').trim().toUpperCase();
}

async function loadParticipantAndEvent(db, token) {
  return db.get(
    `
    SELECT
      p.*,
      e.name AS event_name,
      e.description AS event_description,
      e.event_date,
      e.status AS event_status,
      e.distributed_at,
      e.distribution_round
    FROM participants p
    JOIN events e ON e.id = p.event_id
    WHERE p.access_token = ?
    `,
    token
  );
}

function checkPinAccess(req, row) {
  if (!row.pin_hash) {
    return { ok: true, requiresPin: false };
  }
  const providedPin = String(req.get('x-participant-pin') ?? '').trim();
  if (!providedPin) {
    return { ok: false, requiresPin: true, wrongPin: false };
  }
  if (!verifySecret(providedPin, row.pin_hash)) {
    return { ok: false, requiresPin: true, wrongPin: true };
  }
  return { ok: true, requiresPin: false };
}

async function getChecklistWithItems(db, checklistId) {
  const checklist = await db.get('SELECT * FROM checklists WHERE id = ?', checklistId);
  if (!checklist) return null;

  const items = await db.all(
    `
    SELECT id, title, category, notes, priority, sort_order
    FROM checklist_items
    WHERE checklist_id = ?
    ORDER BY sort_order ASC, id ASC
    `,
    checklist.id
  );

  return {
    displayName: checklist.display_name,
    giftPreferences: checklist.gift_preferences,
    specificSuggestions: checklist.specific_suggestions,
    dislikes: checklist.dislikes,
    additionalNotes: checklist.additional_notes,
    isSubmitted: Number(checklist.is_submitted) === 1,
    submittedAt: checklist.submitted_at,
    updatedAt: checklist.updated_at,
    items: items.map((item) => ({
      id: item.id,
      title: item.title,
      category: item.category,
      notes: item.notes,
      priority: item.priority,
      sortOrder: item.sort_order,
    })),
  };
}

export function createPortalRouter(db) {
  const router = Router();

  router.post('/lookup', async (req, res) => {
    const code = normalizeAccessCode(req.body?.accessCode);
    if (!code || code.length < 4) {
      return res.status(400).json({ error: 'Please enter a valid participant access code.' });
    }

    const participant = await db.get(
      'SELECT access_token FROM participants WHERE access_code = ?',
      code
    );

    if (!participant) {
      return res.status(404).json({ error: 'Access code not found. Please check with your event organizer.' });
    }

    return res.json({ token: participant.access_token });
  });

  router.get('/:token', async (req, res) => {
    const token = String(req.params.token ?? '').trim();
    const row = await loadParticipantAndEvent(db, token);
    if (!row) {
      return res.status(404).json({ error: 'Invalid or expired participant link.' });
    }

    const pinCheck = checkPinAccess(req, row);
    if (!pinCheck.ok) {
      return res.status(pinCheck.wrongPin ? 401 : 200).json({
        requiresPin: true,
        error: pinCheck.wrongPin ? 'Incorrect PIN. Please try again.' : undefined,
        eventName: row.event_name,
        participantName: row.name,
      });
    }

    const ownStatusRow = await db.get(
      'SELECT status, submitted_at FROM submission_statuses WHERE participant_id = ?',
      row.id
    );

    const ownChecklistRow = await db.get(
      'SELECT id FROM checklists WHERE participant_id = ?',
      row.id
    );

    const ownChecklist = ownChecklistRow ? await getChecklistWithItems(db, ownChecklistRow.id) : null;

    let assignedChecklist = null;
    if (row.event_status === 'distributed') {
      const assignment = await db.get(
        `
        SELECT a.assigned_checklist_id, a.distribution_date, a.distribution_round
        FROM assignments a
        WHERE a.event_id = ? AND a.recipient_participant_id = ?
        `,
        row.event_id,
        row.id
      );

      if (assignment) {
        const target = await getChecklistWithItems(db, assignment.assigned_checklist_id);
        if (target) {
          assignedChecklist = {
            displayName: target.displayName,
            giftPreferences: target.giftPreferences,
            specificSuggestions: target.specificSuggestions,
            dislikes: target.dislikes,
            additionalNotes: target.additionalNotes,
            items: target.items,
            distributionDate: assignment.distribution_date,
            distributionRound: assignment.distribution_round,
          };
        }
      }
    }

    return res.json({
      requiresPin: false,
      event: {
        id: row.event_id,
        name: row.event_name,
        description: row.event_description,
        eventDate: row.event_date,
        status: row.event_status,
        distributedAt: row.distributed_at,
      },
      participant: {
        name: row.name,
        email: row.email,
        departmentOrGroup: row.department_or_group,
        accessCode: row.access_code,
        hasPin: Boolean(row.pin_hash),
      },
      submissionStatus: ownStatusRow?.status ?? 'not_started',
      checklist: ownChecklist,
      assignedChecklist,
    });
  });

  router.put('/:token/checklist', async (req, res) => {
    const token = String(req.params.token ?? '').trim();
    const row = await loadParticipantAndEvent(db, token);
    if (!row) {
      return res.status(404).json({ error: 'Invalid or expired participant link.' });
    }

    const pinCheck = checkPinAccess(req, row);
    if (!pinCheck.ok) {
      return res.status(401).json({ error: 'PIN verification is required.' });
    }

    if (row.event_status === 'distributed') {
      return res.status(409).json({
        error: 'Random distribution has already been completed. Checklists are now locked.',
      });
    }

    const submit = Boolean(req.body?.submit);
    const displayName = String(req.body?.displayName ?? row.name).trim();
    const giftPreferences = String(req.body?.giftPreferences ?? '').trim();
    const specificSuggestions = String(req.body?.specificSuggestions ?? '').trim();
    const dislikes = String(req.body?.dislikes ?? '').trim();
    const additionalNotes = String(req.body?.additionalNotes ?? '').trim();
    const rawItems = Array.isArray(req.body?.items) ? req.body.items : [];

    const items = rawItems
      .map((item, idx) => ({
        title: String(item?.title ?? '').trim(),
        category:
          item?.category === 'specific_suggestion' ? 'specific_suggestion' : 'desired_item',
        notes: String(item?.notes ?? '').trim(),
        priority: ['must_have', 'nice_to_have', 'flexible'].includes(item?.priority)
          ? item.priority
          : 'nice_to_have',
        sortOrder: idx,
      }))
      .filter((item) => item.title.length > 0);

    if (!displayName || displayName.length < 2) {
      return res.status(400).json({ error: 'Display name on checklist must be at least 2 characters.' });
    }

    if (submit) {
      const hasContent =
        giftPreferences.length > 0 ||
        specificSuggestions.length > 0 ||
        items.length > 0;
      if (!hasContent) {
        return res.status(400).json({
          error:
            'Please provide at least gift preferences, specific suggestions, or one desired item before submitting.',
        });
      }
    }

    const checklistRow = await db.get(
      'SELECT id, is_submitted, submitted_at FROM checklists WHERE participant_id = ?',
      row.id
    );

    if (!checklistRow) {
      return res.status(500).json({ error: 'Participant checklist record is missing.' });
    }

    const nowIso = new Date().toISOString();
    const nextIsSubmitted = submit ? 1 : Number(checklistRow.is_submitted) === 1 ? 1 : 0;
    const nextStatus = nextIsSubmitted === 1 ? 'submitted' : 'draft';
    const nextSubmittedAt =
      nextIsSubmitted === 1 ? checklistRow.submitted_at || nowIso : null;

    await runInTransaction(db, async (tx) => {
      await tx.run(
        `
        UPDATE checklists
        SET display_name = ?,
            gift_preferences = ?,
            specific_suggestions = ?,
            dislikes = ?,
            additional_notes = ?,
            is_submitted = ?,
            submitted_at = ?,
            updated_at = ?
        WHERE id = ? AND event_id = ?
        `,
        displayName,
        giftPreferences,
        specificSuggestions,
        dislikes,
        additionalNotes,
        nextIsSubmitted,
        nextSubmittedAt,
        nowIso,
        checklistRow.id,
        row.event_id
      );

      await tx.run('DELETE FROM checklist_items WHERE checklist_id = ?', checklistRow.id);

      for (const item of items) {
        await tx.run(
          `
          INSERT INTO checklist_items (
            checklist_id, event_id, title, category, notes, priority, sort_order
          ) VALUES (?, ?, ?, ?, ?, ?, ?)
          `,
          checklistRow.id,
          row.event_id,
          item.title,
          item.category,
          item.notes,
          item.priority,
          item.sortOrder
        );
      }

      await tx.run(
        `
        UPDATE submission_statuses
        SET status = ?,
            submitted_at = ?,
            updated_at = ?
        WHERE participant_id = ? AND event_id = ?
        `,
        nextStatus,
        nextSubmittedAt,
        nowIso,
        row.id,
        row.event_id
      );
    });

    return res.json({
      submissionStatus: nextStatus,
      checklist: await getChecklistWithItems(db, checklistRow.id),
    });
  });

  router.post('/:token/pin', async (req, res) => {
    const token = String(req.params.token ?? '').trim();
    const row = await loadParticipantAndEvent(db, token);
    if (!row) {
      return res.status(404).json({ error: 'Invalid or expired participant link.' });
    }

    if (row.pin_hash) {
      const currentPin = String(req.body?.currentPin ?? req.get('x-participant-pin') ?? '').trim();
      if (!currentPin || !verifySecret(currentPin, row.pin_hash)) {
        return res.status(401).json({ error: 'Current PIN is required and must match.' });
      }
    }

    const newPin = String(req.body?.newPin ?? '').trim();
    if (!newPin) {
      await db.run(
        'UPDATE participants SET pin_hash = NULL, updated_at = ? WHERE id = ?',
        new Date().toISOString(),
        row.id
      );
      return res.json({ hasPin: false });
    }

    if (!/^[a-zA-Z0-9]{4,12}$/.test(newPin)) {
      return res.status(400).json({ error: 'PIN must be 4-12 alphanumeric characters.' });
    }

    const pinHash = hashSecret(newPin);
    await db.run(
      'UPDATE participants SET pin_hash = ?, updated_at = ? WHERE id = ?',
      pinHash,
      new Date().toISOString(),
      row.id
    );

    return res.json({ hasPin: true });
  });

  return router;
}
