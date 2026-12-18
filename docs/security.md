# Seguridad, sesiones y aislamiento

> **Estado vigente (18-12-2026):** la aplicación utiliza API y PostgreSQL para todas las cuentas y finanzas; frontend y API se sirven desde una imagen Docker. El Blueprint de Render y los documentos legales 1.0 describen la configuración actual. Las secciones de fases previas conservadas abajo son históricas y no describen funcionalidades vigentes cuando discrepan de [despliegue y operación](deployment.md). No hay analítica ni beneficios publicados; la persistencia local financiera está fuera del producto.


## Prototipo actual

Registro local de cuentas ficticias, sin usuarios precargados. Los datos de cuenta y finanzas se guardan en localStorage por ID; la sesión por pestaña en sessionStorage caduca a las ocho horas. PBKDF2-SHA256 de Web Crypto, 600.000 iteraciones y salt individual aleatoria para la clave de prueba, sin texto plano. Requiere HTTPS o localhost. No enviar credenciales a ningún servidor.

**No es autenticación ni autorización segura.** Cualquiera con acceso a almacenamiento, DevTools o scripts del origen puede leer, modificar o borrar los registros o simular una sesión. Los datos financieros no se cifran. No hay recuperación, protección robusta ante fuerza bruta, sincronización ni transacciones entre claves o pestañas. Usar exclusivamente datos inventados y contraseñas no reutilizadas; no habilitar uso real. El nuevo namespace no importa los datos de demostración anteriores. La eliminación local no acredita borrado de copias del navegador o archivos exportados.

## API requerida para producción

- Registro/login, recuperación segura y revocación/cierre servidor. Considerar ASP.NET Core Identity con hashing reforzado y políticas contra fuerza bruta; no inventar criptografía, no almacenar texto plano. Definir MFA opcional y gestión de sesiones simultáneas. Decisión de Fase 1: no exigir verificación de correo para alta/uso ordinario; el servidor diferencia correo declarado de comprobado. Diseñar controles de prueba de titularidad para recuperación, cambio, operaciones sensibles, notificaciones privadas e invitaciones, sin permitir apropiarse de cuentas mediante correos ajenos. No confundir una autodeclaración de mayoría de edad con identidad o edad verificada.
- Sesión con cookie `HttpOnly`, `Secure`, `SameSite` adecuada y protección CSRF, expiración por inactividad y absoluta; rotar identificador al autenticar, invalidar en logout, cambio de clave y revocación. No persistir tokens de autenticación en localStorage. HTTPS obligatorio, CSP y protección XSS, CORS restrictivo si aplica.
- Cada consulta y mutación verifica identidad y propietario en server, mediante claims autenticados y condiciones de acceso. Nunca confiar en `userId` del cliente; no permitir enumeración o acceso directo por id ajeno. Filtrar históricos, exportaciones, imágenes, reglas, registros hijos y conexiones. Pruebas negativas entre cuentas, incluidas URLs manipuladas y sesiones simultáneas.
- Principio de mínimo privilegio, PostgreSQL no expuesto públicamente, secretos fuera de Git, TLS, cifrado de datos y backups donde corresponda, logs sin credenciales ni importes/glosas sensibles innecesarios; trazabilidad de eventos y operaciones relevantes con retención definida.
- Integración bancaria: secretos/link tokens en backend, firma de webhooks y procesamiento idempotente. No pedir claves bancarias a través de Minori. Respuestas de error sin revelar datos internos.
- Auditoría de dependencias, actualizaciones regulares, pruebas de respaldo y restauración, plan de respuesta a incidentes y procedimiento de notificación. Revisar OWASP ASVS y los requisitos aplicables antes de una publicación.

## Requisitos adicionales de Fase 1 (pendientes)

- **Modo local:** no transmitir finanzas sin activar explícitamente sincronización o compartir registros seleccionados. Diseñar aislamiento por perfil/dispositivo, almacenamiento protegido y política de bloqueo, cierre de sesión, respaldos y recuperación; no reutilizar `sessionStorage` del demo como bóveda real. Probar pérdida/robo de dispositivo, dispositivos compartidos, XSS, duplicación de datos, conflicto y borrado en todas las copias. No anunciar que cifrado en disco o navegador equivale a cifrado de extremo a extremo.
- **Invitaciones:** tokens aleatorios de alta entropía, de un solo uso, caducables, sin datos privados y con almacenamiento seguro en servidor; excluir tokens de logs, referers, analítica y previsualizaciones públicas. El enlace habilita un flujo de aceptación de usuario autenticado, nunca una consulta directa; confirmar y limitar acceso al único compromiso asociado. Revocar invitaciones y membresías e impedir reuso y escalada de permisos; probar accesos de terceros antes y después de revocar. Definir protección frente al reenvío no deseado y el mecanismo de identidad/confirmación antes de lanzar.
- **Soporte ocasional:** no ofrecer listado general de finanzas a un operador. Acceso específico y temporal, previa autorización del usuario por finalidad/recurso y auditado con motivo, inicio/fin, actor y revocación. Diferenciar operaciones de administración técnica o incidentes legalmente justificadas; proteger registros y minimizar acceso directo privilegiado a la base de datos. El administrador inicial será el titular; MFA y cuentas individuales para todo personal que se incorpore, mínimo privilegio y revisión periódica.
- **Correo y métricas:** no enviar detalles financieros a direcciones no comprobadas; separar avisos operativos de recordatorios/marketing, aplicar consentimiento y baja por finalidad. No instalar SDK externo de publicidad, huellas de navegador ni telemetría individual que contradiga las decisiones de privacidad; validar anonimización de métricas y tratar sugerencias identificables como datos personales.

No anunciar seguridad real ni conformidad hasta implementar y verificar los controles.

## API de cuentas de desarrollo

El primer incremento implementa hash de contraseña mediante PasswordHasher de ASP.NET Core, cookie HttpOnly/SameSite Strict (Secure salvo desarrollo HTTP), token aleatorio con hash en PostgreSQL, revocación en servidor, caducidad absoluta de ocho horas, limitación inicial por IP, cabecera no simple obligatoria para escrituras y ausencia de CORS. El ID esperado en cabecera solo se compara con la sesión; no se utiliza para elegir un propietario. La prueba es optativa y queda bloqueada fuera de Development. Pendientes controles y pruebas de producción descritos arriba; no usar datos reales.

## Persistencia financiera API

Los comandos se autorizan mediante la sesión del servidor y se comparan con el propietario esperado por la UI. Cada agregado queda asociado por PK/FK a la cuenta y se actualiza atómicamente con una revisión; una revisión desactualizada produce 409. El borrado de cuenta elimina las sesiones y el perfil financiero mediante relaciones en cascada. La prueba Docker queda restringida a loopback, PostgreSQL no publica puerto y la contraseña de desarrollo se conserva en un archivo ignorado por Git. El modo HTTP de desarrollo y la ausencia de auditoría/backup probado impiden considerar esta entrega apta para producción.
