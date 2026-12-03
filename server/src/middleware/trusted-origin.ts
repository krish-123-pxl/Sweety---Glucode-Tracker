import type { RequestHandler } from 'express';
import { ApiError } from '../errors';

export function requireTrustedOrigin(allowedOrigin: string): RequestHandler {
  return (req, _res, next) => {
    if (req.get('Origin') !== allowedOrigin) {
      throw new ApiError(
        403,
        'UNTRUSTED_ORIGIN',
        'Request origin is not allowed.',
      );
    }
    next();
  };
}
