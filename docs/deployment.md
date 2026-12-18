# Despliegue y operación de Minori

## Render

El Blueprint en la raíz es la configuración de infraestructura: Web Service Docker en plan 0.5c-512mb, una instancia, PostgreSQL 18 administrado en plan 0.1c-256mb, 5 GB, ambos en Virginia (EE.UU.), acceso externo a Postgres deshabilitado. La región es una decisión de configuración inicial, no una medición de latencia ni una validación jurídica de transferencias. Cambiar la región antes de crear servicios requiere actualizar el Blueprint y la información de privacidad. Revisar costos y capacidad en el Dashboard.

- Dockerfile compila React y publica ASP.NET Core y su wwwroot. CMD ejecuta dotnet Minori.Api.dll; la migración es una ejecución independiente en preDeployCommand.
- Render inyecta DATABASE_URL mediante fromDatabase.connectionString; la aplicación traduce la URL interna a una cadena Npgsql, incluyendo credenciales codificadas y límite de 20 conexiones. El modo TLS Prefer usa TLS si la conexión interna lo soporta; no acredita autenticación del certificado. La DB solo acepta conexiones internas; no usar esta configuración para DB expuesta a internet.
- PORT=8080 coincide con ASPNETCORE_URLS y Render termina TLS y redirige HTTP en su ingress. No se habilita el middleware que acepta indiscriminadamente cabeceras forwarded. El modo explícito Minori__RenderProxy solo aplica si RENDER=true; la cookie es Secure en Production. Se usa la IP de X-Forwarded-For según el comportamiento documentado de Render, con límites adicionales por cuenta y concurrencia. Verificar en el servicio real la IP observada y que valores inyectados por clientes no permitan eludir el límite. Si se despliega fuera de Render debe configurarse HTTPS y proxies conocidos según el entorno.
- /api/v1/health responde con éxito cuando PostgreSQL es accesible y no hay migraciones pendientes. OpenAPI solo se expone en Development. Las respuestas API no se almacenan en caché. Se aplican cabeceras CSP, HSTS, anti-framing, nosniff y política de permisos.
- El servicio web es stateless; datos financieros, cuenta y sesiones revocables se conservan en PostgreSQL. No requiere almacenamiento web persistente.

Referencias: https://render.com/docs/blueprint-spec , https://render.com/docs/web-services , https://render.com/docs/postgresql-creating-connecting , https://render.com/docs/postgresql-backups

## Operación

- Configurar MFA para Render y GitHub; revisar acceso de administración y propietarios del repositorio; no publicar DATABASE_URL, archivos de entorno ni registros con credenciales.
- Configurar monitoreo de disponibilidad, alertas de capacidad y uso de DB, logs sin información financiera/secretos y revisión regular de dependencias. El rate limiting en memoria corresponde a una sola instancia; distribuir los límites antes de escalar horizontalmente.
- La ventana PITR en Render depende del plan de workspace; verificar su configuración y ejecutar una restauración en una base separada. Registrar las solicitudes de supresión para no reintroducir datos eliminados al restaurar. No descargar copias a equipos compartidos. No se implementa un servicio adicional de backups ni un flujo automático de restauración en este repositorio.
- Antes de admitir información real, validar el contacto público, las condiciones del proveedor, las transferencias y bases jurídicas, el tratamiento de solicitudes de derechos e incidentes y las medidas de conservación. La política y términos 1.0 describen el producto actual; no representan asesoría jurídica ni certificación de cumplimiento.
- Verificar HTTPS, cookie Secure/HttpOnly, registro y revisión de términos, operación financiera, aislamiento cruzado, exportación, borrado con contraseña y persistencia tras reiniciar. Utilizar datos inventados exclusivamente en las verificaciones.
- La aplicación no realiza pagos, conexiones bancarias, recuperación automática por correo, verificación del correo, analítica ni catálogo verificable de beneficios. No se ofrecen esas funciones como si existieran. El soporte y contacto de privacidad requieren atención efectiva del responsable.
