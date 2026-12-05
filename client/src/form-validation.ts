import { z } from 'zod';
import { today } from './readings';

const email = z
  .string()
  .trim()
  .pipe(
    z
      .email('Enter a valid email address.')
      .max(254, 'Email must be 254 characters or fewer.'),
  );
const password = z
  .string()
  .min(1, 'Enter your password.')
  .refine(
    (value) => new TextEncoder().encode(value).length <= 72,
    'Password must use at most 72 UTF-8 bytes.',
  );
export const login = z.object({ email, password });
export const registration = z.object({
  name: z
    .string()
    .trim()
    .min(1, 'Enter your name.')
    .max(100, 'Name must be 100 characters or fewer.'),
  email,
  password: password.refine(
    (value) => [...value].length >= 8,
    'Use at least 8 characters for your password.',
  ),
});

export const readingFields = z.object({
  readingDate: z.iso
    .date('Choose a valid reading date.')
    .refine((date) => date <= today(), 'Reading date cannot be in the future.'),
  glucoseValue: z
    .string()
    .trim()
    .min(1, 'Enter your glucose value.')
    .regex(/^-?\d+$/, 'Enter a whole number for glucose.')
    .transform(Number)
    .pipe(
      z
        .number()
        .min(40, 'Enter a glucose value between 40 and 600 mg/dL.')
        .max(600, 'Enter a glucose value between 40 and 600 mg/dL.'),
    ),
});
