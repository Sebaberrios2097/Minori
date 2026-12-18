/** Fixed order of the five primary mobile destinations. */
export const MOBILE_NAV_PATHS = ['/resumen', '/cuentas', '/movimientos', '/proximamente', '/compromisos'] as const;

/** Derive the selected position from navigation, including direct links and history. */
export function getMobileNavIndex(pathname: string): number {
  const path = pathname.replace(/\/+$/, '') || '/';
  if (path === '/proyecciones') return MOBILE_NAV_PATHS.indexOf('/proximamente');
  return MOBILE_NAV_PATHS.findIndex(destination => path === destination || (destination !== '/resumen' && path.startsWith(`${destination}/`)));
}
