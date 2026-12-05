import { useState, type FormEvent } from 'react';
import { slots, type Reading, type Slot } from './readings';
import { readingFields } from './form-validation';
export type ReadingInput = Omit<Reading, 'id'>;
export function ReadingForm({
  reading,
  date,
  busy,
  onSave,
  onCancel,
  onInvalidInput,
}: {
  reading: Reading | null;
  date: string;
  busy: boolean;
  onSave: (input: ReadingInput) => void;
  onCancel: () => void;
  onInvalidInput: (message: string) => void;
}) {
  const [slot, setSlot] = useState<Slot>(
    reading?.timeSlot || 'MORNING_FASTING',
  );
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const form = new FormData(event.currentTarget);
    const result = readingFields.safeParse(Object.fromEntries(form));
    if (!result.success) {
      const issue = result.error.issues[0]!;
      onInvalidInput(issue.message);
      const field = event.currentTarget.elements.namedItem(
        String(issue.path[0]),
      );
      if (field instanceof HTMLInputElement) field.focus();
      return;
    }
    onSave({ ...result.data, timeSlot: slot });
  }
  return (
    <section className="panel entry" id="reading-entry">
      <h2>{reading ? 'Edit reading' : 'Add a reading'}</h2>
      <form noValidate onSubmit={submit}>
        <fieldset disabled={busy}>
          <label>
            Reading date
            <input
              name="readingDate"
              type="date"
              aria-required="true"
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
              inputMode="numeric"
              name="glucoseValue"
              aria-required="true"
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
