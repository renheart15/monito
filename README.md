# Manito-Manita (Secret Santa) Web Application

A full-stack web application for managing Random Manito-Manita (Secret Santa) gift exchanges with guaranteed derangement matching, strict assignment privacy, and SQLite data integrity constraints.

## Features

- **Organizer Authentication**: Account registration, sign-in, and HTTP-only session cookies backed by `scrypt` password hashing.
- **Event Isolation**: Manage multiple independent Manito-Manita events, each with isolated participants, checklists, submission statuses, and assignments.
- **Participant & Checklist Tracking**: Add, edit, or remove participants before distribution; track live submission statuses (`not_started`, `draft`, `submitted`); compile and review all checklists.
- **Secure Participant Portal (`/p/:token` or Access Code Lookup)**: Each participant receives a unique link and short access code (with optional personal PIN protection) to submit their wishlist (name, gift preferences, structured desired items, specific suggestions, dislikes, and additional notes) and view **only** their assigned checklist (read-only) once distributed.
- **Mathematically Verified Random Derangement**: Uses `crypto.randomInt` rejection-sampling Fisher-Yates (with Sattolo fallback) plus post-generation verification and SQLite triggers/unique constraints to guarantee:
  - Every participant receives exactly one checklist.
  - Every checklist is assigned to exactly one recipient.
  - Zero self-assignments, zero duplicates, and submitted-only eligibility.
- **Safe Distribution & Redistribution Controls**: Blocks distribution until at least 2 participants exist and 100% of checklists are submitted; prevents accidental re-distribution without explicit `REDISTRIBUTE` confirmation; replaces prior assignments atomically in a transaction.

## Quick Start

```bash
npm install
npm --prefix client install
npm run build
npm start
```

- Production server runs at `http://localhost:3001` (serving the built React app and `/api` endpoints).
- For development with hot reload: `npm run dev` (Vite on `http://localhost:5173`, Express API on `http://localhost:3001`).

## Running Tests

```bash
npm test
```
