import { Router } from 'express';
import { runInTransaction } from '../db/database.js';
import { generateAccessCode, generateAccessToken } from '../utils/crypto.js';
import {
  DistributionError,
  executeDistribution,
  validateDistributionReadiness,
} from '../services/distribution.js';

function parseEventId(raw) {
  const id = Number(raw);
  return Number.isInteger(id) && id > 0 ? id : null;
}

async function getOwnedEvent(db, eventId, organizerId) {
  return db.get('SELECT * FROM events WHERE id = ? AND organizer_id = ?', eventId, organizerId);
}

async function getItemsByChecklist(db, eventId) {
  const items = await db.all(
    `
    SELECT id, checklist_id, title, category, notes, priority, sort_order
    FROM checklist_items
    WHERE event_id = ?
    ORDER BY sort_order ASC, id ASC
    `,
    eventId
  );

  const map = new Map();
  for (const item of items) {
    if (!map.has(item.checklist_id)) {
      map.set(item.checklist_id, []);
    }
    map.get(item.checklist_id).push({
      id: item.id,
      title: item.title,
      category: item.category,
      notes: item.notes,
      priority: item.priority,
      sortOrder: item.sort_order,
    });
  }
  return map;
}

export function createEventsRouter(db, { requireOrganizer }) {
  const router = Router();
  router.use(requireOrganizer);

  router.get('/', async (req, res) => {
    const events = await db.all(
      `
      SELECT
        e.*,
        COUNT(p.id) AS participant_count,
        COALESCE(SUM(CASE WHEN ss.status = 'submitted' THEN 1 ELSE 0 END), 0) AS submitted_count,
        COALESCE(SUM(CASE WHEN ss.status = 'draft' THEN 1 ELSE 0 END), 0) AS draft_count,
        COALESCE(SUM(CASE WHEN ss.status = 'not_started' THEN 1 ELSE 0 END), 0) AS not_started_count
      FROM events e
      LEFT JOIN participants p ON p.event_id = e.id
      LEFT JOIN submission_statuses ss ON ss.participant_id = p.id
      WHERE e.organizer_id = ?
      GROUP BY e.id
      ORDER BY e.created_at DESC, e.id DESC
      `,
      req.organizer.id
    );

    return res.json({
      events: events.map((e) => ({
        id: e.id,
        name: e.name,
        description: e.description,
        eventDate: e.event_date,
        status: e.status,
        distributedAt: e.distributed_at,
        distributionRound: e.distribution_round,
        participantCount: Number(e.participant_count ?? 0),
        submittedCount: Number(e.submitted_count ?? 0),
        draftCount: Number(e.draft_count ?? 0),
        notStartedCount: Number(e.not_started_count ?? 0),
        createdAt: e.created_at,
        updatedAt: e.updated_at,
      })),
    });
  });

  router.post('/', async (req, res) => {
    const name = String(req.body?.name ?? '').trim();
    const description = String(req.body?.description ?? '').trim();
    const eventDate = String(req.body?.eventDate ?? '').trim();

    if (!name || name.length < 2) {
      return res.status(400).json({ error: 'Event name must be at least 2 characters.' });
    }
    if (!eventDate) {
      return res.status(400).json({ error: 'Event date is required.' });
    }

    const event = await db.get(
      'INSERT INTO events (organizer_id, name, description, event_date) VALUES (?, ?, ?, ?) RETURNING *',
      req.organizer.id,
      name,
      description,
      eventDate
    );

    return res.status(201).json({
      event: {
        id: event.id,
        name: event.name,
        description: event.description,
        eventDate: event.event_date,
        status: event.status,
        distributedAt: event.distributed_at,
        distributionRound: event.distribution_round,
        participantCount: 0,
        submittedCount: 0,
        draftCount: 0,
        notStartedCount: 0,
        createdAt: event.created_at,
        updatedAt: event.updated_at,
      },
    });
  });

  router.get('/:eventId', async (req, res) => {
    const eventId = parseEventId(req.params.eventId);
    if (!eventId) return res.status(400).json({ error: 'Invalid event ID.' });

    const event = await getOwnedEvent(db, eventId, req.organizer.id);
    if (!event) return res.status(404).json({ error: 'Event not found.' });

    const participants = await db.all(
      `
      SELECT
        p.id,
        p.name,
        p.email,
        p.department_or_group,
        p.notes,
        p.access_token,
        p.access_code,
        (p.pin_hash IS NOT NULL) AS has_pin,
        p.created_at,
        p.updated_at,
        ss.status AS submission_status,
        ss.submitted_at,
        c.id AS checklist_id
      FROM participants p
      LEFT JOIN submission_statuses ss ON ss.participant_id = p.id
      LEFT JOIN checklists c ON c.participant_id = p.id
      WHERE p.event_id = ?
      ORDER BY p.created_at ASC, p.id ASC
      `,
      eventId
    );

    const validation = await validateDistributionReadiness(db, eventId);

    return res.json({
      event: {
        id: event.id,
        name: event.name,
        description: event.description,
        eventDate: event.event_date,
        status: event.status,
        distributedAt: event.distributed_at,
        distributionRound: event.distribution_round,
        createdAt: event.created_at,
        updatedAt: event.updated_at,
      },
      participants: participants.map((p) => ({
        id: p.id,
        name: p.name,
        email: p.email,
        departmentOrGroup: p.department_or_group,
        notes: p.notes,
        accessToken: p.access_token,
        accessCode: p.access_code,
        hasPin: Boolean(p.has_pin),
        submissionStatus: p.submission_status ?? 'not_started',
        submittedAt: p.submitted_at,
        checklistId: p.checklist_id,
        createdAt: p.created_at,
        updatedAt: p.updated_at,
      })),
      validation,
    });
  });

  router.patch('/:eventId', async (req, res) => {
    const eventId = parseEventId(req.params.eventId);
    if (!eventId) return res.status(400).json({ error: 'Invalid event ID.' });

    const event = await getOwnedEvent(db, eventId, req.organizer.id);
    if (!event) return res.status(404).json({ error: 'Event not found.' });

    const name = req.body?.name !== undefined ? String(req.body.name).trim() : event.name;
    const description =
      req.body?.description !== undefined ? String(req.body.description).trim() : event.description;
    const eventDate =
      req.body?.eventDate !== undefined ? String(req.body.eventDate).trim() : event.event_date;

    if (!name || name.length < 2) {
      return res.status(400).json({ error: 'Event name must be at least 2 characters.' });
    }
    if (!eventDate) {
      return res.status(400).json({ error: 'Event date is required.' });
    }

    const nowIso = new Date().toISOString();
    const updated = await db.get(
      'UPDATE events SET name = ?, description = ?, event_date = ?, updated_at = ? WHERE id = ? RETURNING *',
      name,
      description,
      eventDate,
      nowIso,
      eventId
    );

    return res.json({
      event: {
        id: updated.id,
        name: updated.name,
        description: updated.description,
        eventDate: updated.event_date,
        status: updated.status,
        distributedAt: updated.distributed_at,
        distributionRound: updated.distribution_round,
        createdAt: updated.created_at,
        updatedAt: updated.updated_at,
      },
    });
  });

  router.delete('/:eventId', async (req, res) => {
    const eventId = parseEventId(req.params.eventId);
    if (!eventId) return res.status(400).json({ error: 'Invalid event ID.' });

    const event = await getOwnedEvent(db, eventId, req.organizer.id);
    if (!event) return res.status(404).json({ error: 'Event not found.' });

    await db.run('DELETE FROM events WHERE id = ?', eventId);
    return res.json({ ok: true });
  });

  router.post('/:eventId/participants', async (req, res) => {
    const eventId = parseEventId(req.params.eventId);
    if (!eventId) return res.status(400).json({ error: 'Invalid event ID.' });

    const event = await getOwnedEvent(db, eventId, req.organizer.id);
    if (!event) return res.status(404).json({ error: 'Event not found.' });

    if (event.status === 'distributed') {
      return res.status(409).json({
        error: 'Cannot add participants after random distribution has been completed.',
      });
    }

    const name = String(req.body?.name ?? '').trim();
    const email = String(req.body?.email ?? '').trim().toLowerCase();
    const departmentOrGroup = String(req.body?.departmentOrGroup ?? '').trim();
    const notes = String(req.body?.notes ?? '').trim();

    if (!name || name.length < 2) {
      return res.status(400).json({ error: 'Participant name must be at least 2 characters.' });
    }
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return res.status(400).json({ error: 'Participant email format is invalid.' });
    }

    if (email) {
      const dupEmail = await db.get(
        'SELECT id FROM participants WHERE event_id = ? AND lower(email) = ?',
        eventId,
        email
      );
      if (dupEmail) {
        return res.status(409).json({ error: 'A participant with this email already exists in this event.' });
      }
    }

    const accessToken = generateAccessToken();
    let accessCode = generateAccessCode();
    while (await db.get('SELECT id FROM participants WHERE access_code = ?', accessCode)) {
      accessCode = generateAccessCode();
    }

    const participant = await runInTransaction(db, async (tx) => {
      const inserted = await tx.get(
        `
        INSERT INTO participants (
          event_id, name, email, department_or_group, notes, access_token, access_code
        ) VALUES (?, ?, ?, ?, ?, ?, ?)
        RETURNING id
        `,
        eventId,
        name,
        email,
        departmentOrGroup,
        notes,
        accessToken,
        accessCode
      );

      const participantId = Number(inserted.id);

      await tx.run(
        `
        INSERT INTO submission_statuses (event_id, participant_id, status)
        VALUES (?, ?, 'not_started')
        `,
        eventId,
        participantId
      );

      await tx.run(
        `
        INSERT INTO checklists (event_id, participant_id, display_name, is_submitted)
        VALUES (?, ?, ?, 0)
        `,
        eventId,
        participantId,
        name
      );

      return tx.get(
        `
        SELECT p.*, ss.status AS submission_status, ss.submitted_at, c.id AS checklist_id
        FROM participants p
        JOIN submission_statuses ss ON ss.participant_id = p.id
        JOIN checklists c ON c.participant_id = p.id
        WHERE p.id = ?
        `,
        participantId
      );
    });

    return res.status(201).json({
      participant: {
        id: participant.id,
        name: participant.name,
        email: participant.email,
        departmentOrGroup: participant.department_or_group,
        notes: participant.notes,
        accessToken: participant.access_token,
        accessCode: participant.access_code,
        hasPin: false,
        submissionStatus: participant.submission_status,
        submittedAt: participant.submitted_at,
        checklistId: participant.checklist_id,
        createdAt: participant.created_at,
        updatedAt: participant.updated_at,
      },
    });
  });

  router.patch('/:eventId/participants/:participantId', async (req, res) => {
    const eventId = parseEventId(req.params.eventId);
    const participantId = parseEventId(req.params.participantId);
    if (!eventId || !participantId) {
      return res.status(400).json({ error: 'Invalid event or participant ID.' });
    }

    const event = await getOwnedEvent(db, eventId, req.organizer.id);
    if (!event) return res.status(404).json({ error: 'Event not found.' });

    if (event.status === 'distributed') {
      return res.status(409).json({
        error: 'Participants cannot be edited after random distribution has been completed.',
      });
    }

    const existing = await db.get(
      'SELECT * FROM participants WHERE id = ? AND event_id = ?',
      participantId,
      eventId
    );
    if (!existing) {
      return res.status(404).json({ error: 'Participant not found in this event.' });
    }

    const name = req.body?.name !== undefined ? String(req.body.name).trim() : existing.name;
    const email =
      req.body?.email !== undefined ? String(req.body.email).trim().toLowerCase() : existing.email;
    const departmentOrGroup =
      req.body?.departmentOrGroup !== undefined
        ? String(req.body.departmentOrGroup).trim()
        : existing.department_or_group;
    const notes = req.body?.notes !== undefined ? String(req.body.notes).trim() : existing.notes;

    if (!name || name.length < 2) {
      return res.status(400).json({ error: 'Participant name must be at least 2 characters.' });
    }
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return res.status(400).json({ error: 'Participant email format is invalid.' });
    }
    if (email) {
      const dupEmail = await db.get(
        'SELECT id FROM participants WHERE event_id = ? AND lower(email) = ? AND id != ?',
        eventId,
        email,
        participantId
      );
      if (dupEmail) {
        return res.status(409).json({ error: 'Another participant with this email already exists in this event.' });
      }
    }

    const nowIso = new Date().toISOString();
    await runInTransaction(db, async (tx) => {
      await tx.run(
        `
        UPDATE participants
        SET name = ?, email = ?, department_or_group = ?, notes = ?, updated_at = ?
        WHERE id = ? AND event_id = ?
        `,
        name,
        email,
        departmentOrGroup,
        notes,
        nowIso,
        participantId,
        eventId
      );

      await tx.run(
        `
        UPDATE checklists
        SET display_name = ?, updated_at = ?
        WHERE participant_id = ? AND event_id = ? AND is_submitted = 0 AND display_name = ?
        `,
        name,
        nowIso,
        participantId,
        eventId,
        existing.name
      );
    });

    const updated = await db.get(
      `
      SELECT p.*, ss.status AS submission_status, ss.submitted_at, c.id AS checklist_id
      FROM participants p
      JOIN submission_statuses ss ON ss.participant_id = p.id
      JOIN checklists c ON c.participant_id = p.id
      WHERE p.id = ?
      `,
      participantId
    );

    return res.json({
      participant: {
        id: updated.id,
        name: updated.name,
        email: updated.email,
        departmentOrGroup: updated.department_or_group,
        notes: updated.notes,
        accessToken: updated.access_token,
        accessCode: updated.access_code,
        hasPin: Boolean(updated.pin_hash),
        submissionStatus: updated.submission_status,
        submittedAt: updated.submitted_at,
        checklistId: updated.checklist_id,
        createdAt: updated.created_at,
        updatedAt: updated.updated_at,
      },
    });
  });

  router.delete('/:eventId/participants/:participantId', async (req, res) => {
    const eventId = parseEventId(req.params.eventId);
    const participantId = parseEventId(req.params.participantId);
    if (!eventId || !participantId) {
      return res.status(400).json({ error: 'Invalid event or participant ID.' });
    }

    const event = await getOwnedEvent(db, eventId, req.organizer.id);
    if (!event) return res.status(404).json({ error: 'Event not found.' });

    if (event.status === 'distributed') {
      return res.status(409).json({
        error: 'Participants cannot be removed after random distribution has been completed.',
      });
    }

    const info = await db.run(
      'DELETE FROM participants WHERE id = ? AND event_id = ?',
      participantId,
      eventId
    );

    if (info.changes === 0) {
      return res.status(404).json({ error: 'Participant not found in this event.' });
    }

    return res.json({ ok: true });
  });

  router.get('/:eventId/checklists', async (req, res) => {
    const eventId = parseEventId(req.params.eventId);
    if (!eventId) return res.status(400).json({ error: 'Invalid event ID.' });

    const event = await getOwnedEvent(db, eventId, req.organizer.id);
    if (!event) return res.status(404).json({ error: 'Event not found.' });

    const rows = await db.all(
      `
      SELECT
        c.*,
        p.name AS participant_name,
        p.email AS participant_email,
        p.department_or_group,
        ss.status AS submission_status,
        ss.submitted_at AS status_submitted_at
      FROM checklists c
      JOIN participants p ON p.id = c.participant_id
      JOIN submission_statuses ss ON ss.participant_id = p.id
      WHERE c.event_id = ?
      ORDER BY lower(p.name) ASC, p.id ASC
      `,
      eventId
    );

    const itemsByChecklist = await getItemsByChecklist(db, eventId);

    return res.json({
      checklists: rows.map((row) => ({
        id: row.id,
        participantId: row.participant_id,
        participantName: row.participant_name,
        participantEmail: row.participant_email,
        departmentOrGroup: row.department_or_group,
        displayName: row.display_name,
        giftPreferences: row.gift_preferences,
        specificSuggestions: row.specific_suggestions,
        dislikes: row.dislikes,
        additionalNotes: row.additional_notes,
        isSubmitted: Number(row.is_submitted) === 1,
        submissionStatus: row.submission_status,
        submittedAt: row.submitted_at || row.status_submitted_at,
        updatedAt: row.updated_at,
        items: itemsByChecklist.get(row.id) ?? [],
      })),
    });
  });

  router.get('/:eventId/distribution/validate', async (req, res) => {
    const eventId = parseEventId(req.params.eventId);
    if (!eventId) return res.status(400).json({ error: 'Invalid event ID.' });

    const event = await getOwnedEvent(db, eventId, req.organizer.id);
    if (!event) return res.status(404).json({ error: 'Event not found.' });

    const validation = await validateDistributionReadiness(db, eventId);
    return res.json({ validation });
  });

  router.post('/:eventId/distribute', async (req, res) => {
    const eventId = parseEventId(req.params.eventId);
    if (!eventId) return res.status(400).json({ error: 'Invalid event ID.' });

    const event = await getOwnedEvent(db, eventId, req.organizer.id);
    if (!event) return res.status(404).json({ error: 'Event not found.' });

    try {
      const result = await executeDistribution(db, eventId, {
        confirmRedistribute: Boolean(req.body?.confirmRedistribute),
        confirmationText: String(req.body?.confirmationText ?? ''),
      });
      return res.json({ distribution: result });
    } catch (err) {
      if (err instanceof DistributionError) {
        return res.status(err.statusCode).json({
          error: err.message,
          ...err.details,
        });
      }
      throw err;
    }
  });

  router.post('/:eventId/distribution/reset', async (req, res) => {
    const eventId = parseEventId(req.params.eventId);
    if (!eventId) return res.status(400).json({ error: 'Invalid event ID.' });

    const event = await getOwnedEvent(db, eventId, req.organizer.id);
    if (!event) return res.status(404).json({ error: 'Event not found.' });

    const confirmationText = String(req.body?.confirmationText ?? '').trim().toUpperCase();
    if (confirmationText !== 'UNLOCK') {
      return res.status(400).json({
        error: 'Type UNLOCK to confirm clearing current assignments and reopening participant management.',
      });
    }

    const nowIso = new Date().toISOString();
    await runInTransaction(db, async (tx) => {
      await tx.run('DELETE FROM assignments WHERE event_id = ?', eventId);
      await tx.run(
        "UPDATE events SET status = 'collecting', updated_at = ? WHERE id = ?",
        nowIso,
        eventId
      );
    });

    return res.json({ ok: true });
  });

  router.get('/:eventId/assignments', async (req, res) => {
    const eventId = parseEventId(req.params.eventId);
    if (!eventId) return res.status(400).json({ error: 'Invalid event ID.' });

    const event = await getOwnedEvent(db, eventId, req.organizer.id);
    if (!event) return res.status(404).json({ error: 'Event not found.' });

    const rows = await db.all(
      `
      SELECT
        a.id AS assignment_id,
        a.distribution_date,
        a.distribution_round,
        rp.id AS recipient_id,
        rp.name AS recipient_name,
        rp.email AS recipient_email,
        rp.department_or_group AS recipient_group,
        c.id AS checklist_id,
        c.display_name AS checklist_display_name,
        op.id AS owner_id,
        op.name AS owner_name,
        op.email AS owner_email
      FROM assignments a
      JOIN participants rp ON rp.id = a.recipient_participant_id
      JOIN checklists c ON c.id = a.assigned_checklist_id
      JOIN participants op ON op.id = c.participant_id
      WHERE a.event_id = ?
      ORDER BY lower(rp.name) ASC, rp.id ASC
      `,
      eventId
    );

    return res.json({
      eventStatus: event.status,
      distributedAt: event.distributed_at,
      distributionRound: event.distribution_round,
      assignments: rows.map((r) => ({
        id: r.assignment_id,
        distributionDate: r.distribution_date,
        distributionRound: r.distribution_round,
        recipient: {
          id: r.recipient_id,
          name: r.recipient_name,
          email: r.recipient_email,
          departmentOrGroup: r.recipient_group,
        },
        assignedChecklist: {
          id: r.checklist_id,
          displayName: r.checklist_display_name,
          ownerParticipantId: r.owner_id,
          ownerName: r.owner_name,
          ownerEmail: r.owner_email,
        },
      })),
    });
  });

  return router;
}
