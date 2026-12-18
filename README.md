# Minori

Aplicación de finanzas personales. Monorepositorio para el frontend, la API y las reglas del producto. Repositorio de destino: [Sebaberrios2097/Minori](https://github.com/Sebaberrios2097/Minori). La carpeta local preparada el 17-12-2026 no tenía metadatos Git y el acceso de red a GitHub estaba restringido; verificar la vinculación antes del primer commit/push.

## Ejecutar Minori en Docker

Requiere Docker Desktop iniciado y PowerShell 7. Desde la raíz:

```powershell
pwsh -File api/start.ps1
```

Abre **http://127.0.0.1:5090**. Docker construye React y ASP.NET Core, inicia PostgreSQL, aplica las migraciones y sirve la aplicación y la API en el mismo origen. La cuenta y todos los registros financieros de la prueba se guardan en PostgreSQL, no en localStorage. La base se conserva en un volumen privado. No se importan automáticamente cuentas ni registros de las pruebas anteriores del navegador. Solo usar datos inventados y contraseñas de prueba; no publicar el entorno de desarrollo.

Para más detalles, consultar [API y ejecución](api/README.md). Los borradores de privacidad y términos v0.4 no están vigentes. Para verificar el frontend: `npm run test`, `npm run typecheck`, `npm run build` desde frontend.

## Estructura

- `frontend/`: React + TypeScript + Vite, modelos, cliente API y dominio de interfaz; adaptadores locales anteriores conservados para regresiones.
- `api/`: ASP.NET Core 10, EF Core y PostgreSQL; cuentas y finanzas de desarrollo en PostgreSQL. Consulta [cómo ejecutar la API](api/README.md).
- `docs/`: decisiones y reglas del producto.

## Documentación

- [Diseño y accesibilidad](docs/design.md)
- [Arquitectura y convenciones](docs/architecture.md)
- [Reglas financieras y alcance](docs/financial-rules.md)
- [Integración Okaname](docs/okaname.md)
- [Seguridad y sesiones](docs/security.md)
- [Privacidad y cumplimiento](docs/privacy.md)
- [Borrador de política de privacidad](frontend/src/legal/privacy-policy.md)
- [Borrador de términos y condiciones](frontend/src/legal/terms-of-use.md)
- [Plan de implementación](docs/roadmap.md)
- [Verificación de la entrega](docs/validation.md)
