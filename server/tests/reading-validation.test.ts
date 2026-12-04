import { parseReading } from '../src/readings/validation';

const valid = {
  readingDate: '2024-02-29',
  timeSlot: 'AFTER_LUNCH',
  glucoseValue: 100,
};
const midnightInKolkata = new Date('2024-02-29T18:30:00.000Z');

test.each([undefined, null, '', ' '])(
  'requires a glucose value for %p',
  (glucoseValue) => {
    expect(() =>
      parseReading(
        { ...valid, glucoseValue },
        'Asia/Kolkata',
        midnightInKolkata,
      ),
    ).toThrow('Please enter a glucose value.');
  },
);

test.each([39, 601, 100.5, '100', false])(
  'rejects non-integers and values outside the range: %p',
  (glucoseValue) => {
    expect(() =>
      parseReading(
        { ...valid, glucoseValue },
        'Asia/Kolkata',
        midnightInKolkata,
      ),
    ).toThrow('Value must be between 40 and 600 mg/dl.');
  },
);

test.each([
  undefined,
  '',
  '0000-01-01',
  '2023-02-29',
  '2024-02-30',
  '2024-04-31',
  '2024-2-9',
  '2024-02-29T00:00:00Z',
])('rejects invalid calendar date %p', (readingDate) => {
  expect(() =>
    parseReading({ ...valid, readingDate }, 'Asia/Kolkata', midnightInKolkata),
  ).toThrow('Please enter a valid date');
});

test('changes the allowed date at midnight in the configured timezone', () => {
  const marchReading = { ...valid, readingDate: '2024-03-01' };
  const justBefore = new Date(midnightInKolkata.getTime() - 1);
  expect(() => parseReading(marchReading, 'Asia/Kolkata', justBefore)).toThrow(
    'Date cannot be in the future.',
  );
  expect(() => parseReading(marchReading, 'UTC', midnightInKolkata)).toThrow(
    'Date cannot be in the future.',
  );
  expect(
    parseReading(
      marchReading,
      'Asia/Kolkata',
      midnightInKolkata,
    ).readingDate.toISOString(),
  ).toBe('2024-03-01T00:00:00.000Z');
});
