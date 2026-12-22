import type { AccountSession, FinancialSnapshot, FinanceCommand } from '../../frontend/src/data/account-api';

export class ApiError extends Error {
  readonly status: number; constructor(status: number, message: string) { super(message); this.status = status; }
}

export function normalizeOrigin(value: string | undefined) {
  if (!value) throw new Error('Configura EXPO_PUBLIC_MINORI_API_ORIGIN con la URL HTTPS del servidor de pruebas.');
  const url = new URL(value);
  if (url.protocol !== 'https:' || url.username || url.password || url.pathname !== '/' || url.search || url.hash) {
    throw new Error('La URL de Minori debe ser un origen HTTPS sin ruta ni credenciales.');
  }
  return url.origin;
}

/** Native transport prototype. The OS cookie jar, not JS storage, handles the HttpOnly cookie. */
export function createApi(origin: string, transport: typeof fetch = fetch) {
  const base = normalizeOrigin(origin) + '/api/v1';
  async function request<T>(path: string, method = 'GET', body?: unknown, owner?: string): Promise<T> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 15000);
    try {
      const response = await transport(base + path, {
        method, credentials: 'include', cache: 'no-store', redirect: 'error', signal: controller.signal,
        headers: { Accept: 'application/json', 'X-Minori-Request': '1', ...(owner ? { 'X-Minori-Owner': owner } : {}), ...(body === undefined ? {} : { 'Content-Type': 'application/json' }) },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      });
      if (!response.ok) {
        const problem = await response.json().catch(() => null);
        throw new ApiError(response.status, response.status === 401 ? 'Tu sesión no está disponible.' : response.status === 403 ? 'No se pudo comprobar tu autorización.' : response.status === 409 ? 'Los datos cambiaron. Actualiza antes de volver a intentar.' : response.status === 429 ? 'Demasiados intentos. Intenta nuevamente en un minuto.' : typeof problem?.detail === 'string' ? problem.detail : 'No se pudo completar la solicitud.');
      }
      return response.status === 204 ? undefined as T : await response.json() as T;
    } catch (error) {
      if (error instanceof ApiError) throw error;
      throw new Error('No se pudo completar la comunicación con Minori. Comprueba la conexión.');
    } finally { clearTimeout(timer); }
  }
  return {
    login: (email: string, password: string) => request<AccountSession>('/auth/login', 'POST', {email, password}),
    session: () => request<AccountSession>('/auth/session'),
    logout: (owner: string) => request<void>('/auth/logout', 'POST', undefined, owner),
    load: (owner: string) => request<FinancialSnapshot>('/finance', 'GET', undefined, owner),
    execute: (owner: string, revision: number, command: FinanceCommand) => request<FinancialSnapshot>('/finance/commands', 'POST', {...command, revision}, owner),
  };
}

export type MobileApi = ReturnType<typeof createApi>;
