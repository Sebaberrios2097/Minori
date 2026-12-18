# Minori

Aplicación de finanzas personales. Monorepositorio para el frontend, la futura API y las reglas del producto. Repositorio de destino: [Sebaberrios2097/Minori](https://github.com/Sebaberrios2097/Minori). La carpeta local preparada el 17-12-2026 no tenía metadatos Git y el acceso de red a GitHub estaba restringido; verificar la vinculación antes del primer commit/push.

## Primera entrega: frontend de demostración

```powershell
cd frontend
npm ci
npm run dev
```

Vite muestra la URL local al iniciar. Para verificar: `npm run test`, `npm run typecheck`, `npm run build`.

La ruta `/` muestra la landing pública de Minori. Desde ella se puede entrar a la demo en `/login`; el resumen autenticado de demostración está en `/resumen`. Los términos y la política de privacidad siguen siendo públicos y provisionales; las rutas `/terminos` y `/privacidad` muestran los borradores v0.2 (18-12-2026) con índice y descarga del mismo Markdown fuente. No representan condiciones vigentes ni habilitan el registro real.

El acceso usa dos perfiles ficticios y una sesión de demostración por pestaña. No es autenticación real; no ingrese contraseñas, datos bancarios o financieros reales. Todavía no existe API, conexión Okaname ni persistencia en servidor.

## Estructura

- `frontend/`: React + TypeScript + Vite, modelos y servicios de datos ficticios.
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
