import { config } from './config';

export async function getHealth(signal?: AbortSignal): Promise<void> {
  const response = await fetch(
    `${config.VITE_API_BASE_URL.replace(/\/$/, '')}/health`,
    { signal },
  );
  if (!response.ok)
    throw new Error('The service is unavailable. Please try again.');
  const body: unknown = await response.json();
  if (
    !body ||
    typeof body !== 'object' ||
    !('data' in body) ||
    !body.data ||
    typeof body.data !== 'object' ||
    !('status' in body.data) ||
    body.data.status !== 'ok'
  ) {
    throw new Error('The service returned an unexpected response.');
  }
}
