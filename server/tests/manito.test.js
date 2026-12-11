import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { createDatabase } from '../src/db/database.js';
import { createApp } from '../src/app.js';
import { generateDerangement } from '../src/services/distribution.js';

async function startTestServer() {
  const db = createDatabase(':memory:');
  const app = createApp(db, { serveStatic: false });
  const server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  const baseUrl = `http://127.0.0.1:${port}`;
  return {
    db,
    baseUrl,
    close: () => new Promise((resolve) => server.close(resolve)),
  };
}

class CookieClient {
  constructor(baseUrl) {
    this.baseUrl = baseUrl;
    this.cookie = '';
  }

  async request(path, options = {}) {
    const headers = new Headers(options.headers);
    if (this.cookie) {
      headers.set('Cookie', this.cookie);
    }
    if (options.body && !headers.has('Content-Type')) {
      headers.set('Content-Type', 'application/json');
    }
    const res = await fetch(`${this.baseUrl}${path}`, {
      ...options,
      headers,
      body: options.body ? JSON.stringify(options.body) : undefined,
    });
    const setCookie = res.headers.get('set-cookie');
    if (setCookie) {
      this.cookie = setCookie.split(';')[0];
    }
    const data = await res.json().catch(() => ({}));
    return { status: res.status, data };
  }
}

describe('Random Derangement Algorithm', () => {
  it('throws when fewer than 2 participants are provided', () => {
    assert.throws(() => generateDerangement([]), /At least 2 participants/);
    assert.throws(() => generateDerangement([{ participantId: 1 }]), /At least 2 participants/);
  });

  it('guarantees zero self-assignments and exact bijection across N=2, 3, 5, 12', () => {
    for (const size of [2, 3, 5, 12]) {
      const items = Array.from({ length: size }, (_, i) => ({
        participantId: i + 100,
        checklistId: i + 200,
      }));

      for (let run = 0; run < 200; run++) {
        const result = generateDerangement(items);
        assert.equal(result.length, size);

        const assignedIds = new Set();
        for (let i = 0; i < size; i++) {
          assert.notEqual(
            result[i].participantId,
            items[i].participantId,
            `Self-assignment on size=${size}, index=${i}`
          );
          assignedIds.add(result[i].checklistId);
        }
        assert.equal(assignedIds.size, size, 'Every checklist must be assigned exactly once');
      }
    }
  });

  it('produces genuinely random assignments across multiple runs', () => {
    const items = Array.from({ length: 5 }, (_, i) => ({
      participantId: i + 1,
      checklistId: i + 1,
    }));
    const outcomes = new Set();
    for (let run = 0; run < 40; run++) {
      const res = generateDerangement(items);
      outcomes.add(res.map((r) => r.checklistId).join(','));
    }
    assert.ok(outcomes.size > 5, `Expected diverse random outcomes, got ${outcomes.size}`);
  });
});

describe('Database Integrity Constraints', () => {
  it('enforces no self-assignment, no duplicates, no unsubmitted, and event isolation at SQLite level', async () => {
    const db = createDatabase(':memory:');

    const orgRes = await db.get(
      "INSERT INTO organizers (name, email, password_hash) VALUES ('Org', 'org@test.com', 'hash') RETURNING id"
    );
    const orgId = Number(orgRes.id);

    const ev1 = Number(
      (
        await db.get(
          "INSERT INTO events (organizer_id, name, event_date) VALUES (?, 'Event 1', '2026-12-20') RETURNING id",
          orgId
        )
      ).id
    );
    const ev2 = Number(
      (
        await db.get(
          "INSERT INTO events (organizer_id, name, event_date) VALUES (?, 'Event 2', '2026-12-21') RETURNING id",
          orgId
        )
      ).id
    );

    const p1 = Number(
      (
        await db.get(
          "INSERT INTO participants (event_id, name, access_token, access_code) VALUES (?, 'Alice', 't1', 'C1') RETURNING id",
          ev1
        )
      ).id
    );
    const p2 = Number(
      (
        await db.get(
          "INSERT INTO participants (event_id, name, access_token, access_code) VALUES (?, 'Bob', 't2', 'C2') RETURNING id",
          ev1
        )
      ).id
    );
    const p3 = Number(
      (
        await db.get(
          "INSERT INTO participants (event_id, name, access_token, access_code) VALUES (?, 'Dan', 't2b', 'C2B') RETURNING id",
          ev1
        )
      ).id
    );
    const p3OtherEvent = Number(
      (
        await db.get(
          "INSERT INTO participants (event_id, name, access_token, access_code) VALUES (?, 'Cara', 't3', 'C3') RETURNING id",
          ev2
        )
      ).id
    );

    const c1Unsubmitted = Number(
      (
        await db.get(
          "INSERT INTO checklists (event_id, participant_id, display_name, is_submitted) VALUES (?, ?, 'Alice', 0) RETURNING id",
          ev1,
          p1
        )
      ).id
    );
    const c2Submitted = Number(
      (
        await db.get(
          "INSERT INTO checklists (event_id, participant_id, display_name, is_submitted) VALUES (?, ?, 'Bob', 1) RETURNING id",
          ev1,
          p2
        )
      ).id
    );
    const c3Submitted = Number(
      (
        await db.get(
          "INSERT INTO checklists (event_id, participant_id, display_name, is_submitted) VALUES (?, ?, 'Dan', 1) RETURNING id",
          ev1,
          p3
        )
      ).id
    );
    const c3OtherEvent = Number(
      (
        await db.get(
          "INSERT INTO checklists (event_id, participant_id, display_name, is_submitted) VALUES (?, ?, 'Cara', 1) RETURNING id",
          ev2,
          p3OtherEvent
        )
      ).id
    );

    // 1. Prevent assigning unsubmitted checklist
    await assert.rejects(
      db.run(
        "INSERT INTO assignments (event_id, recipient_participant_id, assigned_checklist_id, distribution_date) VALUES (?, ?, ?, '2026-12-11')",
        ev1,
        p2,
        c1Unsubmitted
      ),
      /Checklist must be submitted/
    );

    // Mark c1 submitted now
    await db.run('UPDATE checklists SET is_submitted = 1 WHERE id = ?', c1Unsubmitted);

    // 2. Prevent self-assignment
    await assert.rejects(
      db.run(
        "INSERT INTO assignments (event_id, recipient_participant_id, assigned_checklist_id, distribution_date) VALUES (?, ?, ?, '2026-12-11')",
        ev1,
        p1,
        c1Unsubmitted
      ),
      /Self-assignment is not allowed/
    );

    // 3. Prevent cross-event assignment
    await assert.rejects(
      db.run(
        "INSERT INTO assignments (event_id, recipient_participant_id, assigned_checklist_id, distribution_date) VALUES (?, ?, ?, '2026-12-11')",
        ev1,
        p1,
        c3OtherEvent
      ),
      /FOREIGN KEY constraint failed/
    );

    // Valid assignment p1 -> c2Submitted
    await db.run(
      "INSERT INTO assignments (event_id, recipient_participant_id, assigned_checklist_id, distribution_date) VALUES (?, ?, ?, '2026-12-11')",
      ev1,
      p1,
      c2Submitted
    );

    // 4. Prevent duplicate recipient in same event (p1 already received c2Submitted)
    await assert.rejects(
      db.run(
        "INSERT INTO assignments (event_id, recipient_participant_id, assigned_checklist_id, distribution_date) VALUES (?, ?, ?, '2026-12-11')",
        ev1,
        p1,
        c3Submitted
      ),
      /UNIQUE constraint failed/
    );

    // 5. Prevent assigning same checklist to multiple recipients in same event (c2Submitted already assigned to p1)
    await assert.rejects(
      db.run(
        "INSERT INTO assignments (event_id, recipient_participant_id, assigned_checklist_id, distribution_date) VALUES (?, ?, ?, '2026-12-11')",
        ev1,
        p3,
        c2Submitted
      ),
      /UNIQUE constraint failed/
    );

    await db.close();
  });
});

describe('End-to-End Manito-Manita API & Privacy Workflow', () => {
  it('runs complete lifecycle from event creation to distribution, privacy, and redistribution', async () => {
    const srv = await startTestServer();
    try {
      const orgClient = new CookieClient(srv.baseUrl);
      const otherOrgClient = new CookieClient(srv.baseUrl);

      // 1. Register organizer
      const reg = await orgClient.request('/api/auth/register', {
        method: 'POST',
        body: { name: 'Organizer One', email: 'org1@example.com', password: 'password123' },
      });
      assert.equal(reg.status, 201);

      await otherOrgClient.request('/api/auth/register', {
        method: 'POST',
        body: { name: 'Organizer Two', email: 'org2@example.com', password: 'password123' },
      });

      // 2. Create Event
      const evRes = await orgClient.request('/api/events', {
        method: 'POST',
        body: {
          name: 'Office Secret Santa',
          description: 'Budget $25',
          eventDate: '2026-12-24',
        },
      });
      assert.equal(evRes.status, 201);
      const eventId = evRes.data.event.id;

      // Another organizer cannot access this event
      const forbiddenEv = await otherOrgClient.request(`/api/events/${eventId}`);
      assert.equal(forbiddenEv.status, 404);

      // 3. Add 5 participants (+1 extra to test removal before distribution)
      const names = ['Alice', 'Bob', 'Charlie', 'Diana', 'Evan', 'Temp'];
      const participants = [];
      for (const name of names) {
        const pRes = await orgClient.request(`/api/events/${eventId}/participants`, {
          method: 'POST',
          body: {
            name,
            email: `${name.toLowerCase()}@example.com`,
            departmentOrGroup: 'Team A',
            notes: '',
          },
        });
        assert.equal(pRes.status, 201);
        participants.push(pRes.data.participant);
      }

      // Edit and remove Temp before distribution
      const temp = participants.pop();
      const editRes = await orgClient.request(
        `/api/events/${eventId}/participants/${participants[0].id}`,
        {
          method: 'PATCH',
          body: { name: 'Alice Updated', email: 'alice@example.com', departmentOrGroup: 'Eng', notes: '' },
        }
      );
      assert.equal(editRes.status, 200);
      assert.equal(editRes.data.participant.name, 'Alice Updated');

      const delRes = await orgClient.request(`/api/events/${eventId}/participants/${temp.id}`, {
        method: 'DELETE',
      });
      assert.equal(delRes.status, 200);

      // 4. Cannot distribute before all checklists are submitted
      const earlyDist = await orgClient.request(`/api/events/${eventId}/distribute`, {
        method: 'POST',
        body: {},
      });
      assert.equal(earlyDist.status, 400);
      assert.match(earlyDist.data.error, /Waiting for checklist submission/);

      // 5. Participants access portal via code lookup, save draft, then submit
      const lookupRes = await fetch(`${srv.baseUrl}/api/portal/lookup`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ accessCode: participants[0].accessCode }),
      });
      assert.equal(lookupRes.status, 200);
      const lookupData = await lookupRes.json();
      assert.equal(lookupData.token, participants[0].accessToken);

      // Participant 0 sets a PIN and verifies PIN gate
      const setPinRes = await fetch(`${srv.baseUrl}/api/portal/${participants[0].accessToken}/pin`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ newPin: '4321' }),
      });
      assert.equal(setPinRes.status, 200);

      const lockedPortalRes = await fetch(
        `${srv.baseUrl}/api/portal/${participants[0].accessToken}`
      );
      const lockedData = await lockedPortalRes.json();
      assert.equal(lockedData.requiresPin, true);
      assert.equal(lockedData.checklist, undefined);

      // Save draft for participant 0 first -> still blocks distribution
      const draftRes = await fetch(
        `${srv.baseUrl}/api/portal/${participants[0].accessToken}/checklist`,
        {
          method: 'PUT',
          headers: {
            'Content-Type': 'application/json',
            'X-Participant-Pin': '4321',
          },
          body: JSON.stringify({
            displayName: 'Alice Updated',
            giftPreferences: 'Pour-over coffee',
            specificSuggestions: 'Hario V60',
            dislikes: 'Scented candles',
            additionalNotes: 'No dairy snacks',
            items: [{ title: 'Coffee Beans', category: 'desired_item', notes: 'Light roast', priority: 'must_have' }],
            submit: false,
          }),
        }
      );
      assert.equal(draftRes.status, 200);
      assert.equal((await draftRes.json()).submissionStatus, 'draft');

      // Submit checklists for all 5 participants
      for (let i = 0; i < participants.length; i++) {
        const p = participants[i];
        const headers = { 'Content-Type': 'application/json' };
        if (i === 0) headers['X-Participant-Pin'] = '4321';

        const subRes = await fetch(`${srv.baseUrl}/api/portal/${p.accessToken}/checklist`, {
          method: 'PUT',
          headers,
          body: JSON.stringify({
            displayName: i === 0 ? 'Alice Updated' : p.name,
            giftPreferences: `Preferences for ${p.name}`,
            specificSuggestions: `Suggestion for ${p.name}`,
            dislikes: `Dislikes for ${p.name}`,
            additionalNotes: `Notes for ${p.name}`,
            items: [
              {
                title: `Item for ${p.name}`,
                category: 'desired_item',
                notes: 'Any color',
                priority: 'nice_to_have',
              },
            ],
            submit: true,
          }),
        });
        assert.equal(subRes.status, 200);
        assert.equal((await subRes.json()).submissionStatus, 'submitted');
      }

      // Organizer compiles and reviews checklists
      const compiledRes = await orgClient.request(`/api/events/${eventId}/checklists`);
      assert.equal(compiledRes.status, 200);
      assert.equal(compiledRes.data.checklists.length, 5);
      assert.ok(compiledRes.data.checklists.every((c) => c.isSubmitted));

      // 6. Execute random distribution
      const distRes = await orgClient.request(`/api/events/${eventId}/distribute`, {
        method: 'POST',
        body: {},
      });
      assert.equal(distRes.status, 200);
      assert.equal(distRes.data.distribution.totalAssigned, 5);
      assert.equal(distRes.data.distribution.distributionRound, 1);

      // 7. Verify organizer assignment records
      const assignRes = await orgClient.request(`/api/events/${eventId}/assignments`);
      assert.equal(assignRes.status, 200);
      const assignments = assignRes.data.assignments;
      assert.equal(assignments.length, 5);

      const recipientIds = new Set();
      const ownerIds = new Set();
      const assignmentMap = new Map();
      for (const a of assignments) {
        assert.notEqual(a.recipient.id, a.assignedChecklist.ownerParticipantId);
        recipientIds.add(a.recipient.id);
        ownerIds.add(a.assignedChecklist.ownerParticipantId);
        assignmentMap.set(a.recipient.id, a.assignedChecklist.displayName);
      }
      assert.equal(recipientIds.size, 5);
      assert.equal(ownerIds.size, 5);

      // 8. Verify post-distribution locks & privacy
      // Cannot add, edit, or delete participants after distribution
      const addLocked = await orgClient.request(`/api/events/${eventId}/participants`, {
        method: 'POST',
        body: { name: 'Latecomer', email: 'late@example.com', departmentOrGroup: '', notes: '' },
      });
      assert.equal(addLocked.status, 409);

      // Participant cannot modify their own checklist after distribution
      const editChecklistLocked = await fetch(
        `${srv.baseUrl}/api/portal/${participants[1].accessToken}/checklist`,
        {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            displayName: 'Bob Hack',
            giftPreferences: 'Changed',
            items: [],
            submit: true,
          }),
        }
      );
      assert.equal(editChecklistLocked.status, 409);

      // Participant sees ONLY their assigned checklist and nothing about other assignments or who got theirs
      for (let i = 0; i < participants.length; i++) {
        const p = participants[i];
        const headers = i === 0 ? { 'X-Participant-Pin': '4321' } : {};
        const pPortal = await fetch(`${srv.baseUrl}/api/portal/${p.accessToken}`, { headers });
        assert.equal(pPortal.status, 200);
        const pData = await pPortal.json();
        assert.ok(pData.assignedChecklist);
        assert.equal(pData.assignedChecklist.displayName, assignmentMap.get(p.id));
        assert.equal(pData.assignments, undefined);
        assert.equal(pData.assignedChecklist.ownerParticipantId, undefined);
      }

      // Unauthenticated request to organizer assignments is rejected
      const unauthAssign = await fetch(`${srv.baseUrl}/api/events/${eventId}/assignments`);
      assert.equal(unauthAssign.status, 401);

      // 9. Accidental redistribution is prevented without explicit confirmation
      const accidentalRedist = await orgClient.request(`/api/events/${eventId}/distribute`, {
        method: 'POST',
        body: {},
      });
      assert.equal(accidentalRedist.status, 409);
      assert.equal(accidentalRedist.data.code, 'REDISTRIBUTION_CONFIRMATION_REQUIRED');

      // Explicit redistribution replaces previous assignments cleanly
      const confirmRedist = await orgClient.request(`/api/events/${eventId}/distribute`, {
        method: 'POST',
        body: { confirmRedistribute: true, confirmationText: 'REDISTRIBUTE' },
      });
      assert.equal(confirmRedist.status, 200);
      assert.equal(confirmRedist.data.distribution.distributionRound, 2);

      const assignRes2 = await orgClient.request(`/api/events/${eventId}/assignments`);
      assert.equal(assignRes2.data.assignments.length, 5);
      assert.equal(assignRes2.data.distributionRound, 2);
    } finally {
      await srv.close();
    }
  });
});
