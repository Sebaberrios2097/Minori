/** Fixed order of the five primary mobile destinations. */
export const MOBILE_NAV_PATHS = ['/resumen', '/cuentas', '/movimientos', '/proyeccion', '/compromisos'] as const;

/** Derive the selected position from navigation, including direct links and history. */
export function getMobileNavIndex(pathname: string): number {
  const path = pathname.replace(/\/+$/, '') || '/';
  if (path === '/proyecciones' || path === '/proximamente') return MOBILE_NAV_PATHS.indexOf('/proyeccion');
  return MOBILE_NAV_PATHS.findIndex(destination => path === destination || (destination !== '/resumen' && path.startsWith(`${destination}/`)));
}
