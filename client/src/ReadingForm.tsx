import { useState, type FormEvent } from 'react';
import { slots, today, type Reading, type Slot } from './readings';
export type ReadingInput = Omit<Reading, 'id'>;
export function ReadingForm({
  reading,
  date,
  busy,
  onSave,
  onCancel,
}: {
  reading: Reading | null;
  date: string;
  busy: boolean;
  onSave: (input: ReadingInput) => void;
  onCancel: () => void;
}) {
  const [slot, setSlot] = useState<Slot>(
    reading?.timeSlot || 'MORNING_FASTING',
  );
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    onSave({
      readingDate: String(form.get('date')),
      timeSlot: slot,
      glucoseValue: Number(form.get('value')),
    });
  }
  return (
    <section className="panel entry" id="reading-entry">
      <h2>{reading ? 'Edit reading' : 'Add a reading'}</h2>
      <form onSubmit={submit}>
        <fieldset disabled={busy}>
          <label>
            Reading date
            <input
              name="date"
              type="date"
              required
              max={today()}
              defaultValue={reading?.readingDate || date}
            />
          </label>
          <label>
            Time slot
            <select
              value={slot}
              onChange={(e) => setSlot(e.target.value as Slot)}
            >
              {Object.entries(slots).map(([id, label]) => (
                <option key={id} value={id}>
                  {label}
                </option>
              ))}
            </select>
          </label>
          <label>
            Glucose (mg/dL)
            <input
              type="number"
              name="value"
              required
              min="40"
              max="600"
              step="1"
              placeholder="e.g. 105"
              defaultValue={reading?.glucoseValue}
            />
          </label>
          <button className="primary">
            {busy ? 'Please wait…' : reading ? 'Save changes' : 'Save reading'}
          </button>
          {reading && (
            <button type="button" onClick={onCancel}>
              Cancel edit
            </button>
          )}
        </fieldset>
      </form>
    </section>
  );
}
