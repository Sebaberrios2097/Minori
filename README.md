# Minori

Aplicación de finanzas personales. Monorepositorio para el frontend, la futura API y las reglas del producto. Repositorio de destino: [Sebaberrios2097/Minori](https://github.com/Sebaberrios2097/Minori). La carpeta local preparada el 17-12-2026 no tenía metadatos Git y el acceso de red a GitHub estaba restringido; verificar la vinculación antes del primer commit/push.

## Prueba de registro y persistencia local

```powershell
cd frontend
npm ci
npm run dev
```

Vite muestra la URL local al iniciar. Para verificar: `npm run test`, `npm run typecheck`, `npm run build`.

La ruta `/` muestra la landing pública. Crea una cuenta local ficticia en `/registro`, entra en `/login` y accede al resumen en `/resumen`. Los borradores de términos y privacidad v0.3 siguen siendo públicos, no vigentes y descargables.

El registro exige alias, correo inventado, una contraseña exclusiva de prueba (mínimo 12 caracteres), confirmación, declaración de mayoría de edad y aceptación informada de la prueba y de los borradores. Se conserva exclusivamente el hash PBKDF2-SHA256 con salt aleatoria, no la clave original. Las cuentas y los registros financieros quedan en localStorage, separados por ID; la sesión se mantiene por pestaña durante ocho horas. Cada alta empieza con Efectivo de $0 CLP y sin otros datos. No se importan las sesiones o datos del demo previo.

Esta prueba no es autenticación segura ni persistencia en servidor: no ingresar datos reales ni contraseñas reutilizadas. El almacenamiento puede ser inspeccionado/modificado y se pierde al borrar los datos del sitio. No hay recuperación remota ni sincronización, API, pagos ni Okaname. Utilizar HTTPS o localhost. En Configuración es posible editar el alias, exportar, vaciar registros y eliminar la cuenta local.

## Estructura

- `frontend/`: React + TypeScript + Vite, modelos y repositorios locales de prueba; fixtures solo en tests.
- `api/`: lugar reservado para ASP.NET Core 10 y la persistencia futura.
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
