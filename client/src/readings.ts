export const slots = {
  MORNING_FASTING: 'Morning fasting',
  AFTER_BREAKFAST: 'After breakfast',
  AFTER_LUNCH: 'After lunch',
  AFTER_DINNER: 'After dinner',
};
export type Slot = keyof typeof slots;
export interface Reading {
  id: string;
  readingDate: string;
  timeSlot: Slot;
  glucoseValue: number;
}
export interface Report {
  chart?: Omit<Reading, 'id'>[];
  startDate: string;
  endDate: string;
  highest: number | null;
  lowest: number | null;
  average: number | null;
  count: number;
  readings?: Pick<Reading, 'id' | 'timeSlot' | 'glucoseValue'>[];
}
export const periods = {
  daily: 'Daily',
  'month-to-date': 'Month to date',
  monthly: 'Previous month',
};
export type Period = keyof typeof periods;
export function today() {
  return new Intl.DateTimeFormat('sv-SE', {
    timeZone: import.meta.env.VITE_APP_TIMEZONE || 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());
}
export function displayDate(date: string) {
  return new Intl.DateTimeFormat(undefined, {
    dateStyle: 'medium',
    timeZone: 'UTC',
  }).format(new Date(date + 'T00:00:00Z'));
}
