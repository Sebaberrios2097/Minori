# Plan de implementación

> **Estado vigente (18-12-2026):** la aplicación utiliza API y PostgreSQL para todas las cuentas y finanzas; frontend y API se sirven desde una imagen Docker. El Blueprint de Render describe la configuración; los documentos y flujos legales 1.0 se conservan suspendidos durante el uso privado (ver [reactivación](privacy.md)). Las secciones de fases previas conservadas abajo son históricas y no describen funcionalidades vigentes cuando discrepan de [despliegue y operación](deployment.md). No hay analítica ni beneficios publicados; la persistencia local financiera está fuera del producto.


## Entrega de interfaz inicial

- [x] Monorepo local con área reservada de API.
- [x] React, TypeScript, Vite y módulos de navegación web; tema claro/oscuro.
- [x] Perfiles, login/logout/expiración de demostración y conjuntos de datos ficticios separados.
- [x] Panel mensual, navegación, productos con cuentas y tarjetas/cupos, movimientos, compromisos, categorías y proyecciones de prueba.
- [x] Registro manual de prueba de productos, movimientos simples y transferencias pareadas, categoría y compromiso de un vencimiento.
- [x] Directorio de cuentas, tarjetas, líneas y efectivo en el sidebar; páginas de detalle por producto y vista Facturación de tarjetas. Inversiones excluidas.
- [x] Categorías y subcategorías administrables y eliminables con confirmación, conservación de los registros financieros asociados, consolidación mensual de gastos y proyección de compromisos en Proyección.
- [x] Calendario mensual recurrente de tarjeta, estimación de ciclos por mes de pago, ajuste de meses cortos, excepciones en estados de cuenta y exclusión de tarjetas; conciliación y calendarios bancarios verificados pendientes.
- [x] Beneficios de demostración filtrados por día y compatibilidad de productos, mediante contrato independiente; fuente real pendiente de confirmación.
- [x] Vistas públicas de términos/privacidad en borrador, switch de consentimiento opcional ficticio, exportación y restablecimiento del demo.
- [x] Landing pública con identidad de Minori, presentación de funcionalidades, acceso al entorno de demostración y enlaces legales provisionales.
- [x] Incorporar el SVG oficial entregado en el componente de marca compartido.
- [ ] Definir e incorporar tipografía final.
- [ ] Detallar y revisar diseño con el usuario; auditoría de accesibilidad y pruebas de componentes/flujo extensas.

## Fase 1: privacidad, alcance y modelo comercial

- [x] Levantamiento de decisiones iniciales ([privacy.md](privacy.md)): objetivo internacional, público mayor de edad con autodeclaración, correo sin verificación obligatoria para alta/uso ordinario, alias obligatorio, sincronización local opcional, ingreso manual, sugerencias y estadísticas anónimas, soporte excepcional, freemium y posible publicidad sin cesión de datos, beta privada → pública → comercial.
- [x] Responsable previsto confirmado a título personal y borradores v0.2 de política/condiciones incorporados en las rutas públicas, con sus textos fuente descargables; no son políticas vigentes ni se ha publicado una versión de producción.
- [ ] Completar identificación contractual, contacto oficial/operativo, formalización comercial y tributaria, mercados habilitados y proveedores; HostGator São Paulo es candidato, no decisión de contratación. Evaluar transferencias internacionales y eventual cambio de responsable si se constituye una entidad.
- [ ] Validar evaluación jurídica/de riesgos, suficiencia de autodeclaración de edad según mercados, bases de tratamiento y eventual evaluación de impacto, diseño de recuperación y control del correo para operaciones sensibles.
- [ ] Cerrar contrato de persistencia híbrida, alcance offline/cuenta, ciclo de sincronización/borrado y controles de soporte; detallar sugerencias, anonimización, preferencias de correo, retención y publicidad si se decide incorporar.
- [ ] Revisar alcance y permisos de compromisos compartidos mediante invitación antes de construir o habilitar funcionalidad; adjuntos y Okaname quedan fuera del lanzamiento inicial.
- [ ] No habilitar beta con datos reales hasta completar comprobación de privacidad, autenticación, autorización, infraestructura y seguridad. No presentar el levantamiento como acreditación de cumplimiento.

## Prueba de persistencia local

- [x] Cuentas ficticias creadas desde cero, declaración 18+, aceptación de borradores v0.3 y sesión local.
- [x] Finanzas persistentes en localStorage, alta con efectivo base de $0 y catálogo de categorías base aprovisionado automáticamente, sin movimientos de ejemplo; separación funcional por ID, exportación, reset y eliminación local.
- [ ] Autenticación segura, recuperación, sincronización, protección de finanzas y verificación de derechos reales: bloqueo de publicación con datos reales.

- [x] Alta/edición manual de productos, estrella predeterminada en cards, personalización visual y asociación de líneas a cuentas de depósito. Cupos CLP/USD, fechas y montos facturados/pago mínimo manuales de tarjetas; ciclos y conciliación de estados de cuenta automáticos pendientes.
- [x] Módulo Facturación de tarjetas: estados de cuenta manuales por cierre, historial, filtro mensual, total por moneda, fechas de pago y próximos cierres informados. Pendientes: facturación y conciliación bancaria automáticas, mora y bloqueos confirmados.

## API y dominio completo (pendiente)

- Autenticación y autorización real multiusuario, PostgreSQL para cuentas/sincronización opcional, repositorio local, transacciones, migraciones, pruebas de aislamiento y de sincronización, contratos OpenAPI.
- [ ] Aprovisionar automáticamente el catálogo completo de categorías y subcategorías base de cada cuenta nueva en el alta de la API, junto con el efectivo de $0 CLP, de forma transaccional e idempotente, por propietario. Disponible desde el primer acceso sin botón ni petición adicional; conservar los datos existentes al vincular/sincronizar. Ver criterios de aceptación en [architecture.md](architecture.md).
- Cálculos financieros consistentes, historial y todas las reglas de cuotas, recurrencia, abonos, excedentes, devoluciones, conciliación y cambios/anulación, categorías/subcategorías, reglas por texto y tarjeta PNG. Completar primera versión v1.0.
- Gestión real de derechos y consentimientos, texto legal y políticas operativas revisadas, gestión de incidentes y respaldo.
- Despliegue Docker Compose, HTTPS y recuperación; verificar producción y publicación Git.

## Futuro

Integración Okaname, estados de cuenta/ciclos y facturación, presupuestos, metas, compromisos colaborativos y app móvil nativa. Reutilizar contratos y design tokens, no asumir reutilización literal del DOM en móvil.

## Primer incremento API

- [x] Proyecto ASP.NET Core 10, modelo inicial de cuentas/sesiones, migración y documentación OpenAPI.
- [x] Cliente React de cuenta optativo en Development, con datos financieros locales independientes.
- [ ] Verificar integración contra PostgreSQL y en navegador; completar requisitos de seguridad y privacidad de cuenta real.
- [ ] Diseñar e implementar el contrato de sincronización voluntaria y recursos financieros con validaciones de servidor.

## Persistencia directa en API (módulos disponibles)

- [x] Cliente React de cuenta y finanzas conectado exclusivamente a API.
- [x] Comandos financieros de productos, preferencias, categorías, movimientos, compromisos, facturación, reset y eliminación.
- [x] Agregado PostgreSQL con revisión y migración inicial; Compose y Dockerfile multietapa.
- [ ] Ejecutar prueba integral en Docker, confirmar migración, persistencia tras reinicio y funcionamiento interactivo.
- [ ] Evaluar normalización por entidad y escalabilidad; seguridad y cumplimiento de producción, sincronización híbrida, abonos y colaboración.
