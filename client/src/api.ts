import { z } from 'zod';
import { config } from './config';

function apiFetch(path: string, options?: RequestInit) {
  return fetch(`${config.VITE_API_BASE_URL.replace(/\/$/, '')}${path}`, {
    ...options,
    credentials: 'include',
  });
}

export class RequestError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

export async function requestEnvelope<T>(
  path: string,
  options: RequestInit = {},
): Promise<T> {
  const response = await apiFetch(path, {
    signal: AbortSignal.timeout(15000),
    ...options,
  });
  if (!response.ok) {
    const body = await response.json().catch(() => null);
    throw new RequestError(
      response.status,
      body?.error?.message || 'The request failed. Please try again.',
    );
  }
  if (response.status === 204) return undefined as T;
  return response.json();
}

export async function requestData<T>(
  path: string,
  options?: RequestInit,
): Promise<T> {
  const body = await requestEnvelope<{ data: T } | undefined>(path, options);
  return body?.data as T;
}

export function sendData(method: string, data: unknown): RequestInit {
  return {
    method,
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(data),
  };
}

export function errorMessage(error: unknown) {
  return error instanceof RequestError
    ? error.message
    : 'Could not reach the service. Please try again.';
}

const profileSchema = z.object({
  data: z.object({
    id: z.uuid(),
    name: z.string(),
    email: z.email(),
    role: z.enum(['PATIENT', 'DOCTOR']),
  }),
});
export type UserProfile = z.infer<typeof profileSchema>['data'];

export async function getCurrentUser(
  signal?: AbortSignal,
): Promise<UserProfile | null> {
  const response = await apiFetch('/auth/me', { signal });
  if (response.status === 401) return null;
  if (!response.ok) throw new Error('Could not load your session.');
  return profileSchema.parse(await response.json()).data;
}

export async function logout(): Promise<void> {
  const response = await apiFetch('/auth/logout', {
    method: 'POST',
    signal: AbortSignal.timeout(8000),
  });
  if (response.status !== 204)
    throw new Error('Could not sign out. Please try again.');
}

export async function getHealth(signal?: AbortSignal): Promise<void> {
  const response = await apiFetch('/health', { signal });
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
