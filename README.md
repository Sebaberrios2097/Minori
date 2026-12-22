# Minori

Aplicación web de finanzas personales. Monorepositorio React/TypeScript, ASP.NET Core 10, EF Core y PostgreSQL 18. Frontend y API se compilan en una sola imagen Docker y se sirven desde el mismo origen; los datos de cuenta y finanzas se registran en PostgreSQL.

> **Uso privado:** los flujos legales (mayoría de edad, términos, política de privacidad y consentimientos) están suspendidos temporalmente en frontend y API; se conserva su código, documentación y esquema. No se generan aceptaciones implícitas. No habilitar acceso público a esta versión. Ver [reactivación](docs/privacy.md).

## Alojamiento en Railway

Minori está desplegado en Railway mediante los servicios `minori` y `minori-db`, utilizando el `Dockerfile` de la raíz. La aplicación Android se conectará al mismo origen HTTPS de la API, configurado al compilar el APK. Las descargas Android se distribuyen mediante GitHub Releases y se enlazan desde la landing. Consultar [operación en Railway](docs/deployment.md#railway) y [plan móvil](docs/mobile-plan.md).

## Alojamiento alternativo en Render

`render.yaml` define un Web Service Docker y PostgreSQL administrado, ambos en Virginia (Estados Unidos). El plan web es 0.5c-512mb y la base 0.1c-256mb con 5 GB de almacenamiento. Render inyecta DATABASE_URL interna; la base no admite conexiones externas y el servicio web utiliza HTTPS de Render. La configuración no incluye contraseñas ni requiere publicarlas.

1. Subir el repositorio a GitHub.
2. En Render, seleccionar **New → Blueprint**, conectar el repositorio y seleccionar la rama que contiene render.yaml.
3. Revisar nombres, región y costos; aplicar el Blueprint. Se construye la imagen, se ejecuta dotnet /app/Minori.Api.dll --migrate y se inicia el servicio con ASPNETCORE_ENVIRONMENT=Production. El CMD de la imagen también comprueba y aplica las migraciones pendientes antes de escuchar tráfico HTTP.
4. Comprobar que /api/v1/health responde 200, abrir la URL HTTPS asignada y verificar registro, inicio de sesión, movimientos, aislamiento, exportación, cierre y eliminación. Utilizar datos sintéticos en la verificación y eliminar las cuentas creadas.

No se necesita un Static Site independiente, disco persistente del Web Service ni publicar un puerto PostgreSQL. El servicio no importa automáticamente datos del navegador ni de la base local. Consultar [operación y controles](docs/deployment.md).

Para un Web Service Docker creado manualmente, dejar **Docker Command vacío** (usar el CMD de la imagen) y configurar DATABASE_URL con la URL interna de Render PostgreSQL, ASPNETCORE_ENVIRONMENT=Production, PORT=8080 y Minori__RenderProxy=true. No es necesario un Pre-Deploy Command manual: el arranque integrado realiza las migraciones. El log indica comienzo del proceso, comprobación de conexión, migración y arranque HTTP por separado; no se abre el puerto si falla la inicialización de PostgreSQL.

## Docker local

Con Docker Desktop iniciado y PowerShell 7, desde la raíz:

```powershell
pwsh -File api/start.ps1
```

Abre http://127.0.0.1:5090. Compose construye la misma aplicación, aplica migraciones e inicia PostgreSQL en una red privada y volumen persistente. El entorno local utiliza HTTP limitado a loopback y Development para las herramientas de diagnóstico; las funcionalidades y la persistencia son las mismas que en la aplicación web, con los flujos legales suspendidos. No exponer ese puerto externamente.

## Verificación

Desde frontend: npm run test, npm run typecheck, npm run build. Desde la raíz: dotnet run --project api/tests/FinanceTests y, con Docker iniciado, pwsh -File api/tests/smoke.ps1.

## Documentación

- [API y ejecución](api/README.md)
- [Despliegue y operación](docs/deployment.md)
- [Arquitectura](docs/architecture.md)
- [Modelo de base de datos y diagrama entidad-relación](docs/database.md)
- [Diseño y accesibilidad](docs/design.md)
- [Reglas financieras](docs/financial-rules.md)
- [Integración Okaname](docs/okaname.md)
- [Seguridad y sesiones](docs/security.md)
- [Privacidad](docs/privacy.md)
- [Política de privacidad v1.0](frontend/src/legal/privacy-policy.md)
- [Términos y condiciones v1.0](frontend/src/legal/terms-of-use.md)
- [Roadmap](docs/roadmap.md)
- [Aplicación Android (en desarrollo)](mobile/README.md)
- [Plan móvil](docs/mobile-plan.md)
- [Verificaciones](docs/validation.md)
