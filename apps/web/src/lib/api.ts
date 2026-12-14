/** Thin client for the Nest checkout API. */
const BASE =
  import.meta.env.VITE_API_URL || (import.meta.env.PROD ? 'https://nitecap-server.onrender.com' : '');

export class ApiError extends Error {
  constructor(message: string, readonly status: number, readonly reference?: string) {
    super(message);
  }
}

export async function api<T>(path: string, init: { body?: unknown; token?: string } = {}): Promise<T> {
  const headers: Record<string, string> = {};
  if (init.body !== undefined) headers['Content-Type'] = 'application/json';
  if (init.token) headers.Authorization = `Bearer ${init.token}`;
  const response = await fetch(BASE + path, {
    method: init.body !== undefined ? 'POST' : 'GET',
    headers,
    body: init.body !== undefined ? JSON.stringify(init.body) : undefined,
  });
  let data: { error?: string; reference?: string } & T;
  try {
    data = await response.json();
  } catch {
    throw new ApiError('Checkout is unavailable. Please email hi@nitecapcocktail.com.', response.status);
  }
  if (!response.ok) throw new ApiError(data.error || 'Please try again.', response.status, data.reference ?? undefined);
  return data;
}

/**
 * The API sleeps when idle (Render free plan) and takes ~15s to start. Poke it as soon as
 * anyone opens the site so it's awake by the time they reach checkout.
 */
export function wakeApi() {
  if (import.meta.env.PROD) fetch(`${BASE}/api/catalog`, { priority: 'low' } as RequestInit).catch(() => {});
}

/** kobo → "₦5,000" */
/** kobo → "₦5,000", or "₦32,987.50" when there are kobo (never "₦32,987.5") */
export const money = (kobo: number) => {
  const whole = kobo % 100 === 0;
  return new Intl.NumberFormat('en-NG', {
    style: 'currency', currency: 'NGN', maximumFractionDigits: whole ? 0 : 2, minimumFractionDigits: whole ? 0 : 2,
  }).format(kobo / 100);
};
