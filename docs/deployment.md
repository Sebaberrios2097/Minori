# Despliegue y operación de Minori

> **Estado actual: uso privado.** No exponer esta versión a terceros. Las referencias al flujo legal 1.0 de este documento son requisitos para reactivar antes de publicar; actualmente están suspendidos. El Blueprint sin controles de acceso adicionales deja la aplicación accesible en Internet. Ver [privacidad y reactivación](privacy.md).

## Railway

El proyecto comprobado en Railway contiene el servicio web `minori` y PostgreSQL `minori-db` con volumen. El Blueprint de Render no configura Railway. Revisar en Railway la región, el plan, los límites y costos vigentes; la configuración puede cambiar.

Para desplegar, conectar el repositorio al servicio web y usar el `Dockerfile` de la raíz. Compila React y publica ASP.NET Core con `wwwroot`; su comando `--migrate-and-run` comprueba PostgreSQL, aplica migraciones pendientes y luego inicia HTTP. Mantener una instancia y revisar la compatibilidad de cambios de esquema antes de escalar o actualizar.

El dominio confirmado para web y API móvil es `https://minori.byteseb.cl`. La landing consulta GitHub Releases del repositorio público `Sebaberrios2097/Minori`; el APK no se almacena ni se sirve desde Railway.

Configurar `ASPNETCORE_ENVIRONMENT=Production`, puerto de escucha y `DATABASE_URL` en las variables del servicio. El puerto de Railway debe coincidir con el de la aplicación (el Blueprint de Render usa 8080). En el proyecto comprobado, la URI usa referencias a `POSTGRES_USER`, `POSTGRES_PASSWORD`, `RAILWAY_PRIVATE_DOMAIN` y `POSTGRES_DB` de `minori-db`. No publicar valores ni logs con secretos; mantener la DB en red privada y verificar el escape de credenciales en la URI. TLS Prefer no autentica el certificado: no usarlo para una DB expuesta a Internet.

Revisar los logs y comprobar `/api/v1/health`: solo devuelve éxito si PostgreSQL es accesible y no hay migraciones pendientes. En el despliegue comprobado la conexión, migraciones y healthcheck tuvieron éxito, pero se registró «Failed to determine the https port for redirect». Un servicio activo no demuestra acceso seguro.

No generar un dominio público ni exponer esta versión a terceros hasta resolver HTTPS y configurar y verificar proxies confiables para Railway, cabeceras reenviadas, IP de cliente y límites. `Minori__RenderProxy` solo se aplica con `RENDER=true`; no habilita por sí solo el manejo de proxy en Railway. Verificar cookies Secure/HttpOnly y controles de acceso antes de publicar.

El servicio web es stateless; los datos persisten en PostgreSQL y su volumen. Railway admite respaldos manuales y automatizados de volúmenes. Comprobar disponibilidad, frecuencia y retención según el plan; no asumir que están activos y probar una restauración en una base separada. Configurar MFA para Railway y GitHub. Referencias: https://docs.railway.com/volumes/reference#backups y https://docs.railway.com/.

## Render (alternativa)

El Blueprint en la raíz es la configuración de infraestructura: Web Service Docker en plan 0.5c-512mb, una instancia, PostgreSQL 18 administrado en plan 0.1c-256mb, 5 GB, ambos en Virginia (EE.UU.), acceso externo a Postgres deshabilitado. La región es una decisión de configuración inicial, no una medición de latencia ni una validación jurídica de transferencias. Cambiar la región antes de crear servicios requiere actualizar el Blueprint y la información de privacidad. Revisar costos y capacidad en el Dashboard.

- Dockerfile compila React y publica ASP.NET Core y su wwwroot. CMD ejecuta dotnet /app/Minori.Api.dll --migrate-and-run: comprueba PostgreSQL, aplica las migraciones pendientes y solo entonces inicia HTTP. El Blueprint de pago conserva la ejecución independiente preDeployCommand (--migrate), preferida para aplicar cambios de esquema antes de arrancar el servicio; la verificación al arrancar es idempotente. El despliegue manual (incluido Free) debe dejar Docker Command vacío; no necesita comandos shell ni un preDeployCommand manual. Compose local conserva su servicio temporal migrate y arranca la aplicación sin repetir las migraciones.
- La inicialización de PostgreSQL emite mensajes de inicio, conexión, migración y arranque; usa una cancelación de 120 segundos y sale con código 1 si falla. Se informa tipo de excepción y SQLSTATE, sin imprimir la cadena de conexión. Los cambios de esquema deben ser compatibles con instancias anteriores que sigan atendiendo tráfico durante la actualización. Mantener una instancia y aplicar migraciones por separado al escalar.
- Render inyecta DATABASE_URL mediante fromDatabase.connectionString; la aplicación traduce la URL interna a una cadena Npgsql, incluyendo credenciales codificadas y límite de 20 conexiones. No se negocia GSS/Kerberos para esta URL de usuario y contraseña. El modo TLS Prefer sigue usando TLS si la conexión interna lo soporta; no acredita autenticación del certificado. La DB solo acepta conexiones internas; no usar esta configuración para DB expuesta a internet.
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

## Migración a persistencia relacional (19-12-2026)
Antes de actualizar un servicio con perfiles JSONB, respaldar y verificar la restauración de PostgreSQL; detener las escrituras de la imagen anterior durante la migración. La versión nueva aplica NormalizeFinance al iniciar, comprueba la reconstrucción de los perfiles antes de quitar DataJson y no inicia HTTP si falla. No ejecutar el esquema antiguo contra la base nueva. Ver [diagrama, pasos y reversión](database.md).
