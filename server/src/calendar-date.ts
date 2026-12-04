import { z } from 'zod';

const message = 'Please enter a valid date in YYYY-MM-DD format.';
export const calendarDateSchema = z.iso
  .date({ error: message })
  .refine((date) => !date.startsWith('0000'), message);
