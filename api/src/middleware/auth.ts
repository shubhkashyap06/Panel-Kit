import type { NextFunction, Request, Response } from 'express';
import type { Deps } from '../deps.js';
import { forbidden, notFound, unauthorized } from '../lib/errors.js';
import type { AuthUser, Role, Site } from '../types.js';

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      user?: AuthUser;
      isPlatformAdmin?: boolean;
      site?: Site;
      role?: Role;
    }
  }
}

/** Verifies the Firebase ID token in `Authorization: Bearer <token>`. */
export function authenticate(deps: Deps) {
  return async (req: Request, _res: Response, next: NextFunction) => {
    const header = req.headers.authorization ?? '';
    const match = /^Bearer\s+(.+)$/i.exec(header);
    if (!match?.[1]) throw unauthorized();
    req.user = await deps.identity.verifyIdToken(match[1]);
    req.isPlatformAdmin = await deps.store.isPlatformAdmin(req.user.uid);
    next();
  };
}

/**
 * Loads `:siteId` and checks the caller's membership.
 * Non-members get 404 (not 403) so site IDs can't be probed.
 */
export function requireSiteRole(deps: Deps, minimum: Role) {
  return async (req: Request, _res: Response, next: NextFunction) => {
    const siteId = String(req.params.siteId ?? '');
    const user = req.user;
    if (!user) throw unauthorized();

    const site = await deps.store.getSite(siteId);
    if (!site) throw notFound('Site not found');

    let role: Role | undefined;
    if (req.isPlatformAdmin) role = 'owner';
    else role = (await deps.store.getMember(siteId, user.uid))?.role;

    if (!role) throw notFound('Site not found');
    if (minimum === 'owner' && role !== 'owner') throw forbidden('Only site owners can do this');

    req.site = site;
    req.role = role;
    next();
  };
}
