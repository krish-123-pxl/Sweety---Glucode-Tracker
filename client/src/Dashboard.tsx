import { lazy, Suspense, useEffect, useState } from 'react';
import {
  requestData,
  requestEnvelope,
  sendData,
  RequestError,
  errorMessage,
} from './api';
import {
  displayDate,
  periods,
  slots,
  today,
  type Reading,
  type Report,
  type Period,
} from './readings';
import { ReadingForm, type ReadingInput } from './ReadingForm';

const MonthlyChart = lazy(() => import('./MonthlyChart'));

function useResource<T>(
  path: string,
  revision: number,
  onExpired: () => void,
  load = requestData<T>,
) {
  const [attempt, retry] = useState(0);
  const key = JSON.stringify([path, revision, attempt]);
  const [result, setResult] = useState<{
    key: string;
    data?: T;
    error?: string;
  }>();
  useEffect(() => {
    const controller = new AbortController();
    load(path, {
      signal: AbortSignal.any([controller.signal, AbortSignal.timeout(15000)]),
    })
      .then((data) => {
        if (!controller.signal.aborted) setResult({ key, data });
      })
      .catch((error) => {
        if (controller.signal.aborted) return;
        if (error instanceof RequestError && error.status === 401) onExpired();
        else setResult({ key, error: errorMessage(error) });
      });
    return () => controller.abort();
  }, [path, key, onExpired, load]);
  return {
    data: result?.key === key ? result.data : undefined,
    error: result?.key === key ? result.error : undefined,
    retry: () => retry((value) => value + 1),
  };
}

function ReportPanel({
  base = '/reports',
  date,
  setDate,
  revision,
  onExpired,
}: {
  base?: string;
  date: string;
  setDate: (date: string) => void;
  revision: number;
  onExpired: () => void;
}) {
  const [period, setPeriod] = useState<Period>('daily');
  const { data, error, retry } = useResource<Report>(
    base +
      '/' +
      period +
      '?date=' +
      date +
      (period === 'monthly' ? '&include=readings' : ''),
    revision,
    onExpired,
  );
  return (
    <section className="panel reports">
      <div className="section-head">
        <h2>Glucose report</h2>
        <label>
          Report date
          <input
            type="date"
            value={date}
            onChange={(e) => {
              if (/^\d{4}-\d{2}-\d{2}$/.test(e.target.value))
                setDate(e.target.value);
            }}
          />
        </label>
      </div>
      <div className="periods" role="group" aria-label="Report period">
        {(Object.keys(periods) as Period[]).map((key) => (
          <button
            key={key}
            aria-pressed={period === key}
            onClick={() => setPeriod(key)}
          >
            {periods[key]}
          </button>
        ))}
      </div>
      {error ? (
        <div role="alert">
          {error} <button onClick={retry}>Retry report</button>
        </div>
      ) : !data ? (
        <p role="status">Loading report…</p>
      ) : (
        <>
          <p className="range">
            {displayDate(data.startDate)}
            {data.startDate !== data.endDate &&
              ' – ' + displayDate(data.endDate)}
          </p>
          <dl className="metrics">
            {(['average', 'highest', 'lowest', 'count'] as const).map((key) => (
              <div key={key}>
                <dt>{key === 'count' ? 'Readings' : key}</dt>
                <dd>
                  {data[key] === null
                    ? '—'
                    : key === 'average'
                      ? data[key].toFixed(1)
                      : data[key]}
                </dd>
                {key !== 'count' && <small>mg/dL</small>}
              </div>
            ))}
          </dl>
          {period === 'monthly' && !!data.chart?.length && (
            <Suspense fallback={<p role="status">Loading chart…</p>}>
              <MonthlyChart readings={data.chart} />
            </Suspense>
          )}
          {data.count === 0 ? (
            <p className="empty">No readings for this period.</p>
          ) : (
            period === 'daily' && (
              <>
                <h3>Daily readings</h3>
                <ul className="daily">
                  {data.readings?.map((row) => (
                    <li key={row.id}>
                      <span>{slots[row.timeSlot]}</span>
                      <strong>{row.glucoseValue} mg/dL</strong>
                    </li>
                  ))}
                </ul>
              </>
            )
          )}
        </>
      )}
    </section>
  );
}

export type Notify = (
  toast: { kind: 'success' | 'error'; message: string } | null,
) => void;

export function DoctorDashboard({ onExpired }: { onExpired: () => void }) {
  const patients = useResource<{ id: string; name: string }[]>(
    '/doctor/patients',
    0,
    onExpired,
  );
  const [selected, setSelected] = useState('');
  const [date, setDate] = useState(today);
  const patientId = selected || patients.data?.[0]?.id;
  return (
    <main className="shell dashboard">
      <h1>Doctor dashboard</h1>
      <section className="panel">
        <h2>Assigned patients</h2>
        {patients.error ? (
          <p role="alert">
            {patients.error} <button onClick={patients.retry}>Retry</button>
          </p>
        ) : !patients.data ? (
          <p role="status">Loading patients…</p>
        ) : !patients.data.length ? (
          <p>No patients assigned.</p>
        ) : (
          <label>
            Patient
            <select
              value={patientId}
              onChange={(event) => setSelected(event.target.value)}
            >
              {patients.data.map((patient) => (
                <option key={patient.id} value={patient.id}>
                  {patient.name}
                </option>
              ))}
            </select>
          </label>
        )}
      </section>
      {patientId && (
        <ReportPanel
          key={patientId}
          base={'/doctor/patients/' + patientId + '/reports'}
          date={date}
          setDate={setDate}
          revision={0}
          onExpired={onExpired}
        />
      )}
    </main>
  );
}

export function Dashboard({
  onExpired,
  setToast,
}: {
  onExpired: () => void;
  setToast: Notify;
}) {
  const [date, setDate] = useState(today);
  const [revision, refresh] = useState(0);
  const [page, setPage] = useState(1);
  const history = useResource<{
    data: Reading[];
    pagination: { page: number; totalPages: number; total: number };
  }>(`/readings?page=${page}&limit=20`, revision, onExpired, requestEnvelope);
  const [editing, setEditing] = useState<Reading | null>(null);
  const [deleting, setDeleting] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  async function mutate(
    method: 'POST' | 'PUT' | 'DELETE',
    id?: string,
    input?: ReadingInput,
  ) {
    if (busy) return;
    setBusy(true);
    setToast(null);
    try {
      await requestData(
        '/readings' + (id ? '/' + id : ''),
        input ? sendData(method, input) : { method },
      );
      if (input) setDate(input.readingDate);
      setToast({
        kind: 'success',
        message:
          method === 'DELETE'
            ? 'Reading deleted.'
            : method === 'PUT'
              ? 'Reading updated.'
              : 'Reading saved.',
      });
      setEditing(null);
      setDeleting(null);
      refresh((n) => n + 1);
    } catch (e) {
      if (e instanceof RequestError && e.status === 401) onExpired();
      else setToast({ kind: 'error', message: errorMessage(e) });
    } finally {
      setBusy(false);
    }
  }
  function edit(row: Reading) {
    setEditing(row);
    setDeleting(null);
    setToast(null);
    requestAnimationFrame(() =>
      document.querySelector<HTMLInputElement>('#reading-entry input')?.focus(),
    );
  }
  return (
    <main className="shell dashboard">
      <h1>Glucose dashboard</h1>
      <div className="dashboard-grid">
        <ReportPanel
          date={date}
          setDate={setDate}
          revision={revision}
          onExpired={onExpired}
        />
        <ReadingForm
          onInvalidInput={(message) => setToast({ kind: 'error', message })}
          key={editing?.id || revision + ':' + date}
          reading={editing}
          date={date > today() ? today() : date}
          busy={busy}
          onCancel={() => setEditing(null)}
          onSave={(input) =>
            void mutate(editing ? 'PUT' : 'POST', editing?.id, input)
          }
        />
      </div>
      <section className="panel history">
        <h2>Reading history</h2>
        {history.error ? (
          <p role="alert">
            {history.error}{' '}
            <button onClick={history.retry}>Retry history</button>
          </p>
        ) : !history.data ? (
          <p role="status">Loading readings…</p>
        ) : !history.data.data.length ? (
          <p className="empty">Your saved readings will appear here.</p>
        ) : (
          <ul>
            {history.data.data.map((row) => (
              <li key={row.id}>
                <div>
                  <strong>{displayDate(row.readingDate)}</strong>
                  <small>{slots[row.timeSlot]}</small>
                </div>
                <strong>{row.glucoseValue} mg/dL</strong>
                <div className="actions">
                  {deleting === row.id ? (
                    <>
                      <span>Delete this reading?</span>
                      <button
                        disabled={busy}
                        onClick={() => void mutate('DELETE', row.id)}
                      >
                        Confirm delete
                      </button>
                      <button disabled={busy} onClick={() => setDeleting(null)}>
                        Cancel
                      </button>
                    </>
                  ) : (
                    <>
                      <button disabled={busy} onClick={() => edit(row)}>
                        Edit
                      </button>
                      <button
                        disabled={busy}
                        onClick={() => setDeleting(row.id)}
                      >
                        Delete
                      </button>
                    </>
                  )}
                </div>
              </li>
            ))}
          </ul>
        )}
        {history.data && history.data.pagination.totalPages > 1 && (
          <nav className="actions" aria-label="Reading history pages">
            <button
              disabled={busy || history.data.pagination.page === 1}
              onClick={() => setPage(history.data!.pagination.page - 1)}
            >
              Previous
            </button>
            <span>
              Page {history.data.pagination.page} of{' '}
              {history.data.pagination.totalPages}
            </span>
            <button
              disabled={
                busy ||
                history.data.pagination.page ===
                  history.data.pagination.totalPages
              }
              onClick={() => setPage(history.data!.pagination.page + 1)}
            >
              Next
            </button>
          </nav>
        )}
      </section>
    </main>
  );
}
