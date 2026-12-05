import bcrypt from 'bcrypt';
import { Router, type Request, type Response } from 'express';
import { rateLimit } from 'express-rate-limit';
import { z } from 'zod';
import type { Environment } from '../config/env';
import { ApiError } from '../errors';
import { Prisma, type PrismaClient } from '../generated/prisma/client';
import { requireTrustedOrigin } from '../middleware/trusted-origin';
import type { createSession } from './session';

const passwordWorkFactor = 12;
// Compare unknown users against a fixed bcrypt digest at the same cost as real users.
const dummyPasswordHash =
  '$2b$12$FPddvFu62x5tl0j1AyVTnObqyVTA83Kf/dEudv98NiW4/9hxTJ45u';
const emailSchema = z.string().trim().toLowerCase().pipe(z.email().max(254));
const passwordSchema = z
  .string()
  .min(1, 'Please enter your password.')
  .refine(
    (value) => Buffer.byteLength(value, 'utf8') <= 72,
    'Password must use at most 72 UTF-8 bytes.',
  );
const loginSchema = z.object({ email: emailSchema, password: passwordSchema });
const registrationSchema = loginSchema.extend({
  name: z.string().trim().min(1, 'Please enter your name.').max(100),
  password: passwordSchema.refine(
    (value) => [...value].length >= 8,
    'Password must be at least 8 characters.',
  ),
});

const profileFields = {
  role: true,
  id: true,
  name: true,
  email: true,
} satisfies Prisma.UserSelect;

type AuthDatabase = Pick<PrismaClient, 'user'>;

function parseInput<T>(schema: z.ZodType<T>, body: unknown): T {
  const result = schema.safeParse(body);
  if (!result.success) {
    throw new ApiError(
      400,
      'INVALID_INPUT',
      result.error.issues[0]?.message ?? 'Invalid request.',
    );
  }
  return result.data;
}

export function createAuthRouter(
  config: Pick<Environment, 'CLIENT_ORIGIN'>,
  database: AuthDatabase,
  session: ReturnType<typeof createSession>,
) {
  const router = Router();
  const originGuard = requireTrustedOrigin(config.CLIENT_ORIGIN);
  const limitAttempts = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 20,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    handler: () => {
      throw new ApiError(
        429,
        'TOO_MANY_REQUESTS',
        'Too many attempts. Please try again later.',
      );
    },
  });

  router.use((_req, res, next) => {
    res.set('Cache-Control', 'no-store');
    next();
  });

  router.post('/register', originGuard, limitAttempts, async (req, res) => {
    const { name, email, password } = parseInput(registrationSchema, req.body);
    const passwordHash = await bcrypt.hash(password, passwordWorkFactor);
    try {
      const user = await database.user.create({
        data: { name, email, passwordHash },
        select: profileFields,
      });
      session.start(res, user.id);
      res.status(201).json({ data: user });
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002'
      ) {
        throw new ApiError(
          409,
          'EMAIL_IN_USE',
          'An account with that email already exists.',
        );
      }
      throw error;
    }
  });

  router.post('/login', originGuard, limitAttempts, async (req, res) => {
    const { email, password } = parseInput(loginSchema, req.body);
    const user = await database.user.findUnique({
      where: { email },
      select: { ...profileFields, passwordHash: true },
    });
    const valid = await bcrypt.compare(
      password,
      user?.passwordHash ?? dummyPasswordHash,
    );
    if (!user || !valid) {
      throw new ApiError(
        401,
        'INVALID_CREDENTIALS',
        'Email or password is incorrect.',
      );
    }
    const profile = {
      id: user.id,
      name: user.name,
      email: user.email,
      role: user.role,
    };
    session.start(res, profile.id);
    res.json({ data: profile });
  });

  router.get(
    '/me',
    session.authenticate,
    async (_req: Request, res: Response<unknown, { userId: string }>) => {
      const user = await database.user.findUnique({
        where: { id: res.locals.userId },
        select: profileFields,
      });
      if (!user) {
        session.clear(res);
        throw new ApiError(401, 'UNAUTHORIZED', 'Please sign in to continue.');
      }
      res.json({ data: user });
    },
  );

  router.post('/logout', originGuard, (_req, res) => {
    session.clear(res);
    res.status(204).end();
  });

  return router;
}
