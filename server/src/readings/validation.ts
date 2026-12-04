import { z } from 'zod';
import { TimeSlot } from '../generated/prisma/enums';
import { ApiError } from '../errors';
import { calendarDateSchema } from '../calendar-date';

const valueMessage = 'Value must be between 40 and 600 mg/dl.';
const readingSchema = z.strictObject({
  glucoseValue: z
    .number({
      error: ({ input }) =>
        input == null || (typeof input === 'string' && input.trim() === '')
          ? 'Please enter a glucose value.'
          : valueMessage,
    })
    .int(valueMessage)
    .min(40, valueMessage)
    .max(600, valueMessage),
  readingDate: calendarDateSchema,
  timeSlot: z.enum(TimeSlot, { error: 'Please select a valid time slot.' }),
});

export function todayInZone(now: Date, timeZone: string) {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(now);
  const fields = Object.fromEntries(
    parts.map(({ type, value }) => [type, value]),
  );
  return `${fields.year}-${fields.month}-${fields.day}`;
}

export function parseReading(
  input: unknown,
  timeZone: string,
  now = new Date(),
) {
  const result = readingSchema.safeParse(input ?? {});
  if (!result.success) {
    throw new ApiError(
      400,
      'INVALID_INPUT',
      result.error.issues[0]?.message ?? 'Invalid reading.',
    );
  }
  const { readingDate, timeSlot, glucoseValue } = result.data;
  if (readingDate > todayInZone(now, timeZone)) {
    throw new ApiError(400, 'INVALID_INPUT', 'Date cannot be in the future.');
  }
  return {
    readingDate: new Date(`${readingDate}T00:00:00.000Z`),
    timeSlot,
    glucoseValue,
  };
}

export function parseReadingId(input: unknown) {
  const result = z.uuid().safeParse(input);
  if (!result.success)
    throw new ApiError(400, 'INVALID_INPUT', 'Invalid reading ID.');
  return result.data;
}
