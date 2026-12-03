import { parseCookie } from 'cookie';
import type { CookieOptions, RequestHandler, Response } from 'express';
import jwt from 'jsonwebtoken';
import { z } from 'zod';
import type { Environment } from '../config/env';
import { ApiError } from '../errors';

const cookieName = 'sweety_session';
const sessionSeconds = 60 * 60;
const claims = { issuer: 'sweety-api', audience: 'sweety-web' };
const userIdSchema = z.uuid();

export function createSession(
  config: Pick<Environment, 'JWT_SECRET' | 'NODE_ENV'>,
) {
  const key = Buffer.from(config.JWT_SECRET, 'hex');
  const cookieOptions: CookieOptions = {
    httpOnly: true,
    secure: config.NODE_ENV === 'production',
    sameSite: 'lax',
    path: '/api',
  };

  function unauthorized() {
    return new ApiError(401, 'UNAUTHORIZED', 'Please sign in to continue.');
  }

  const authenticate: RequestHandler = (req, res, next) => {
    const token = parseCookie(req.headers.cookie ?? '')[cookieName];
    if (!token) throw unauthorized();

    let payload: string | jwt.JwtPayload;
    try {
      payload = jwt.verify(token, key, { ...claims, algorithms: ['HS256'] });
    } catch {
      throw unauthorized();
    }

    if (typeof payload === 'string' || typeof payload.exp !== 'number')
      throw unauthorized();
    const userId = userIdSchema.safeParse(payload.sub);
    if (!userId.success) throw unauthorized();
    res.locals.userId = userId.data;
    next();
  };

  function start(res: Response, userId: string) {
    const token = jwt.sign({}, key, {
      ...claims,
      algorithm: 'HS256',
      subject: userId,
      expiresIn: sessionSeconds,
    });
    res.cookie(cookieName, token, {
      ...cookieOptions,
      maxAge: sessionSeconds * 1000,
    });
  }

  function clear(res: Response) {
    res.clearCookie(cookieName, cookieOptions);
  }

  return { authenticate, start, clear };
}
