import type { ApiErrorBody } from '@picx/api-types';

import { getToken } from '@/lib/auth';

export const API_URL =
  process.env.EXPO_PUBLIC_API_URL ?? 'http://localhost:8000/api/v1';

export class ApiError extends Error {
  readonly code: string;
  readonly status: number;
  readonly details: unknown;

  constructor(message: string, code: string, status: number, details: unknown) {
    super(message);
    this.name = 'ApiError';
    this.code = code;
    this.status = status;
    this.details = details;
  }
}

interface RequestOptions {
  method?: 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE';
  body?: unknown;
  token?: string | null;
  signal?: AbortSignal;
}

export async function apiRequest<T>(
  path: string,
  options: RequestOptions = {},
): Promise<T> {
  const { method = 'GET', body, signal } = options;
  const headers: Record<string, string> = { Accept: 'application/json' };

  if (body !== undefined) {
    headers['Content-Type'] = 'application/json';
  }

  const token = options.token === undefined ? await getToken() : options.token;
  if (token) {
    headers['Authorization'] = `Token ${token}`;
  }

  let response: Response;
  try {
    response = await fetch(`${API_URL}${path}`, {
      method,
      headers,
      body: body !== undefined ? JSON.stringify(body) : undefined,
      signal,
    });
  } catch (cause) {
    throw new ApiError(
      'Could not reach the picX API. Is the backend running?',
      'network_error',
      0,
      cause,
    );
  }

  if (response.status === 204) {
    return undefined as T;
  }

  const text = await response.text();
  let payload: unknown = null;
  if (text) {
    try {
      payload = JSON.parse(text);
    } catch {
      payload = null;
    }
  }

  if (!response.ok) {
    const errorBody = payload as Partial<ApiErrorBody> | null;
    const code = errorBody?.error?.code ?? 'request_failed';
    const details = errorBody?.error?.details ?? payload;
    const message =
      typeof details === 'string'
        ? details
        : extractMessage(details) ?? `Request failed (${response.status}).`;
    throw new ApiError(message, code, response.status, details);
  }

  return payload as T;
}

function extractMessage(details: unknown): string | null {
  if (typeof details === 'string') return details;
  if (details && typeof details === 'object') {
    const record = details as Record<string, unknown>;
    for (const value of Object.values(record)) {
      if (Array.isArray(value) && typeof value[0] === 'string') return value[0];
      if (typeof value === 'string') return value;
    }
  }
  return null;
}
