import { Router } from 'express';
import { generateSessionId, hashSecret, verifySecret } from '../utils/crypto.js';
import { SESSION_TTL_DAYS, clearSessionCookie, setSessionCookie } from '../middleware/auth.js';

export function createAuthRouter(db, { getSessionOrganizer }) {
  const router = Router();

  router.post('/register', async (req, res) => {
    const name = String(req.body?.name ?? '').trim();
    const email = String(req.body?.email ?? '').trim().toLowerCase();
    const password = String(req.body?.password ?? '');

    if (!name || name.length < 2) {
      return res.status(400).json({ error: 'Name must be at least 2 characters.' });
    }
    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return res.status(400).json({ error: 'A valid email address is required.' });
    }
    if (password.length < 8) {
      return res.status(400).json({ error: 'Password must be at least 8 characters.' });
    }

    const existing = await db.get('SELECT id FROM organizers WHERE lower(email) = ?', email);
    if (existing) {
      return res.status(409).json({ error: 'An account with this email already exists.' });
    }

    const passwordHash = hashSecret(password);
    const inserted = await db.get(
      'INSERT INTO organizers (name, email, password_hash) VALUES (?, ?, ?) RETURNING id, name, email, created_at',
      name,
      email,
      passwordHash
    );

    const organizerId = Number(inserted.id);
    const sessionId = generateSessionId();
    const expiresAt = new Date(Date.now() + SESSION_TTL_DAYS * 24 * 60 * 60 * 1000).toISOString();

    await db.run(
      'INSERT INTO sessions (id, organizer_id, expires_at) VALUES (?, ?, ?)',
      sessionId,
      organizerId,
      expiresAt
    );

    setSessionCookie(req, res, sessionId);

    return res.status(201).json({
      organizer: {
        id: inserted.id,
        name: inserted.name,
        email: inserted.email,
        createdAt: inserted.created_at,
      },
    });
  });

  router.post('/login', async (req, res) => {
    const email = String(req.body?.email ?? '').trim().toLowerCase();
    const password = String(req.body?.password ?? '');

    if (!email || !password) {
      return res.status(400).json({ error: 'Email and password are required.' });
    }

    const organizer = await db.get('SELECT * FROM organizers WHERE lower(email) = ?', email);
    if (!organizer || !verifySecret(password, organizer.password_hash)) {
      return res.status(401).json({ error: 'Invalid email or password.' });
    }

    const sessionId = generateSessionId();
    const expiresAt = new Date(Date.now() + SESSION_TTL_DAYS * 24 * 60 * 60 * 1000).toISOString();

    await db.run(
      'INSERT INTO sessions (id, organizer_id, expires_at) VALUES (?, ?, ?)',
      sessionId,
      organizer.id,
      expiresAt
    );

    setSessionCookie(req, res, sessionId);

    return res.json({
      organizer: {
        id: organizer.id,
        name: organizer.name,
        email: organizer.email,
        createdAt: organizer.created_at,
      },
    });
  });

  router.post('/logout', async (req, res) => {
    const organizer = await getSessionOrganizer(req);
    if (organizer?.sessionId) {
      await db.run('DELETE FROM sessions WHERE id = ?', organizer.sessionId);
    }
    clearSessionCookie(req, res);
    return res.json({ ok: true });
  });

  router.get('/me', async (req, res) => {
    const organizer = await getSessionOrganizer(req);
    if (!organizer) {
      return res.status(401).json({ error: 'Not authenticated.' });
    }
    return res.json({
      organizer: {
        id: organizer.id,
        name: organizer.name,
        email: organizer.email,
        createdAt: organizer.createdAt,
      },
    });
  });

  return router;
}
