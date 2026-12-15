import { createHash, timingSafeEqual } from 'node:crypto';
import { Router } from 'express';
import { z } from 'zod';
import type { Deps } from '../deps.js';
import { conflict, forbidden } from '../lib/errors.js';
import { parseBody } from '../lib/schema.js';

/**
 * First-run setup. On a fresh install (no platform admin yet) the dashboard shows a setup screen
 * that creates the first owner account. It needs SETUP_TOKEN, a secret only the person who
 * deployed PanelKit has (create-panelkit generates it and prints a link containing it), so a
 * stranger who finds a new install first cannot claim it. Once an admin exists this is closed.
 */
export function setupRouter(deps: Deps) {
  const r = Router();

  r.get('/', async (_req, res) => {
    res.json({ data: { needsSetup: !(await deps.store.hasPlatformAdmins()), enabled: !!deps.config.setupToken } });
  });

  r.post('/', async (req, res) => {
    const body = parseBody(z.object({
      token: z.string().min(1).max(200),
      name: z.string().trim().max(80).optional(),
      email: z.string().trim().toLowerCase().email('Enter a valid email address').max(254),
      password: z.string().min(8, 'Use at least 8 characters for the password').max(128),
    }), req.body);

    if (await deps.store.hasPlatformAdmins()) throw conflict('PanelKit is already set up. Sign in instead.');
    const expected = deps.config.setupToken;
    if (!expected) {
      throw forbidden('The setup screen is switched off. Set SETUP_TOKEN (16+ characters) on the server, or run `npm run create-admin -w api -- you@example.com`.');
    }
    if (!sameSecret(body.token, expected)) throw forbidden('That setup code is not right. Use the link printed when PanelKit was deployed.');

    const warning = await deps.identity.prepareEmailSignIn(deps.config.allowSelfServeSites);
    const { uid } = await deps.identity.setPasswordUser(body.email, body.password, body.name || undefined);
    await deps.store.addPlatformAdmin(uid, body.email);
    res.status(201).json({ data: { email: body.email, ...(warning ? { warning } : {}) } });
  });

  return r;
}

/** Constant-time comparison (hashing first makes the lengths equal). */
function sameSecret(a: string, b: string) {
  const h = (s: string) => createHash('sha256').update(s).digest();
  return timingSafeEqual(h(a), h(b));
}
