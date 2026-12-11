export const SESSION_COOKIE_NAME = 'manito_session';
export const SESSION_TTL_DAYS = 7;

export function createAuthMiddleware(db) {
  async function getSessionOrganizer(req) {
    const sessionId = req.cookies?.[SESSION_COOKIE_NAME];
    if (!sessionId || typeof sessionId !== 'string') {
      return null;
    }

    const row = await db.get(
      `
      SELECT s.id AS session_id, s.expires_at, o.id, o.name, o.email, o.created_at
      FROM sessions s
      JOIN organizers o ON o.id = s.organizer_id
      WHERE s.id = ?
      `,
      sessionId
    );

    if (!row) {
      return null;
    }

    if (new Date(row.expires_at).getTime() <= Date.now()) {
      await db.run('DELETE FROM sessions WHERE id = ?', sessionId);
      return null;
    }

    return {
      id: row.id,
      name: row.name,
      email: row.email,
      createdAt: row.created_at,
      sessionId: row.session_id,
    };
  }

  async function requireOrganizer(req, res, next) {
    const organizer = await getSessionOrganizer(req);
    if (!organizer) {
      return res.status(401).json({ error: 'Authentication required. Please sign in as an organizer.' });
    }
    req.organizer = organizer;
    next();
  }

  return { getSessionOrganizer, requireOrganizer };
}

function isHttpsRequest(req) {
  return Boolean(req?.secure || req?.get?.('x-forwarded-proto') === 'https');
}

export function setSessionCookie(req, res, sessionId) {
  res.cookie(SESSION_COOKIE_NAME, sessionId, {
    httpOnly: true,
    sameSite: 'lax',
    secure: isHttpsRequest(req),
    maxAge: SESSION_TTL_DAYS * 24 * 60 * 60 * 1000,
    path: '/',
  });
}

export function clearSessionCookie(req, res) {
  res.clearCookie(SESSION_COOKIE_NAME, {
    httpOnly: true,
    sameSite: 'lax',
    secure: isHttpsRequest(req),
    path: '/',
  });
}
