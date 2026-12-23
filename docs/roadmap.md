# Roadmap de Minori

> **Última actualización: 19-12-2026.** La aplicación utiliza API y PostgreSQL con un modelo financiero relacional; frontend y API se sirven desde una imagen Docker. Los documentos y flujos legales 1.0 se conservan suspendidos durante el uso privado (ver [reactivación](privacy.md)). No hay analítica ni beneficios reales publicados. Las secciones históricas se conservan como registro de evolución, no como lista vigente de pendientes.

Este documento es el registro vivo de funcionalidades de Minori. `[x]` indica una funcionalidad implementada en el código, no necesariamente desplegada ni validada de extremo a extremo; `[ ]` indica una funcionalidad o verificación pendiente. Anotar aquí las nuevas ideas antes de implementarlas, sin asignarles automáticamente una versión o fecha de entrega.

## Funcionalidades implementadas

- [x] **Cuenta y sesión:** registro con alias, correo y contraseña; inicio y cierre de sesión, edición de alias y eliminación de cuenta.
- [x] **Edición y eliminación de compromisos:** conservar abonos/movimientos, edición de planes y datos generales, consulta de vencimientos del mes, pendientes anteriores, sin fecha y futuros, agrupados por categoría/subcategoría; acciones en las tarjetas y asociación opcional de tarjeta de crédito.
- [x] **Estado de tarjetas:** bloqueo manual reversible, estado de pago informado (mora/al día) y aviso de posible mora según el mínimo y los pagos del último cierre confirmado. Sin conexión bancaria.
- [x] **Sobregiro de cuentas:** saldo negativo con línea vinculada; alta exclusivamente desde la cuenta de depósito, sin amortización automática; saldo real principal y cupo/total combinado secundarios en Inicio.
- [x] **Productos financieros:** cuentas de depósito, tarjetas de crédito, líneas de crédito vinculables y efectivo base; alta y edición manual, personalización de tarjetas, selección de producto predeterminado y detalle por cuenta.
- [x] **Movimientos:** ingresos, gastos y transferencias internas, registro, detalle y edición; selección de subcategorías, notas y filtros.
- [x] **Reglas de movimientos:** alta, edición, pausa, orden de prioridad y eliminación de reglas. Aplicación automática a nuevos registros manuales y de Kane u Okaname, con opción de aplicarlas al historial. Ver [reglas financieras](financial-rules.md#reglas-automáticas-de-movimientos).
- [x] **Categorías:** catálogo inicial automático, administración de categorías y subcategorías, colores, íconos y usos múltiples, eliminación sin borrar los movimientos asociados.
- [x] **Compromisos personales:** gastos e ingresos pendientes, vencimientos, cuotas y recurrencias, simulación de pagos/cobros y gestión de abonos vinculados a movimientos (ver estado de validación abajo).
- [x] **Facturación y proyección:** estados de cuenta manuales e historial de tarjetas, ciclos recurrentes, proyección por fecha de pago y calendario de flujo. Las estimaciones no sustituyen los datos bancarios confirmados.
- [x] **Resumen financiero:** información mensual, distribución de gastos y próximos vencimientos.
- [x] **Facturación flexible:** modalidades fijas, ajustadas a hábiles y variables, independientes para cierre/pago; fechas informadas prevalecen sobre estimaciones.
- [x] **Suscripciones:** recurrencia sin término, proyección por período y finalización conservando obligaciones ya generadas.
- [x] **Mejoras de uso:** resumen de saldo y líneas de crédito separado, corrección de efectivo por conciliación, carruseles de cuentas, alta de compromisos en modal, agrupación por categoría y encabezados persistentes.
- [x] **Interfaz:** landing de Minori, navegación adaptativa, tema claro/oscuro y formularios de gestión financiera.
- [x] **Persistencia:** API ASP.NET Core, PostgreSQL relacional, migraciones, aislamiento por propietario y despliegue mediante Docker. Ver [modelo relacional](database.md) y [verificaciones pendientes](validation.md).

## Funcionalidades pendientes (backlog vigente)

### Autenticación

- [ ] **Inicio de sesión con Google.** Revisar factibilidad técnica de integrar Google OAuth 2.0/OpenID Connect con la autenticación actual de Minori. Definir qué cuenta de correo se utilizará para gestionar el proyecto y las credenciales en Google Cloud, así como el correo de soporte/contacto si corresponde. Evaluar el flujo de alta o vinculación con cuentas existentes, evitando duplicidades y manteniendo el aislamiento por propietario. No se ha elegido todavía el correo ni se ha configurado la integración.

### Compromisos compartidos

- [ ] **Compartir compromisos mediante un enlace de invitación.** El propietario debe poder generar y enviar un enlace que redirija a una funcionalidad de aceptación de invitaciones de Minori.
  - Utilizar un mismo enlace HTTPS para web y Android. Cuando exista la aplicación móvil y esté instalada, abrir preferentemente la pantalla de aceptación en Minori mediante Android App Links (evaluar asociación verificada del dominio); si no está instalada o no puede manejar el enlace, abrir esa misma funcionalidad en la web.
  - Si la persona destinataria no ha iniciado sesión, solicitar autenticación y continuar el flujo al regresar.
  - Al aceptar, vincular el compromiso a la cuenta autenticada de la persona destinataria, sin duplicar el compromiso ni dar acceso a los demás datos financieros del propietario.
  - Cada enlace debe tener una vigencia limitada y ser de un solo uso: tras una aceptación exitosa o su expiración, no podrá utilizarse nuevamente.
  - Validar vigencia, uso y permisos en la API; el enlace no debe conceder por sí solo acceso al compromiso ni exponer datos financieros en su URL.
  - Pendiente de definir: duración de la invitación, información compartida, roles y permisos de lectura/edición, revocación y desvinculación. Ver [arquitectura](architecture.md).

### Aplicación móvil Android

> Avance (22-12-2026): cliente Android inicial en `mobile/`, con navegación nativa, prototipo de sesión y consultas de los módulos principales. Se publicó el APK firmado `0.1.0` mediante el workflow de releases públicas de prueba. El segundo incremento agrega el registro de gastos, ingresos y transferencias CLP, incluidos pagos de crédito. Pendiente validar sesión, escrituras, instalación y actualización en Android y completar los formularios restantes.

Plan de trabajo propuesto: [Plan de desarrollo de Minori para Android](mobile-plan.md). El stack, la distribución privada y los criterios de entrega quedan pendientes de aprobación; no se considera implementado ninguno de los puntos por documentar el plan.

- [ ] **Desarrollar una aplicación de Minori para Android.** Consumir la misma API y conservar las reglas financieras, la identidad visual y el aislamiento por propietario de la versión web. Definir el stack móvil, el alcance inicial y la estructura del código dentro del repositorio.
- [ ] **Distribución mediante GitHub.** Mantener el código fuente y los APK de las versiones publicadas en GitHub. Evaluar GitHub Releases para alojar los APK firmados y sus metadatos de versión, y GitHub Actions para automatizar compilación, firma y publicación. Definir cómo se accederá a las descargas si el repositorio es privado, sin incluir tokens de acceso ni claves de firma en el APK o en el código fuente.
- [ ] **Búsqueda de actualizaciones al iniciar.** Consultar GitHub directamente al abrir la aplicación, comparar la versión instalada con la última versión estable publicada y detectar si hay una actualización disponible. Contemplar ausencia de conexión o fallos de consulta sin impedir innecesariamente el uso de la aplicación.
- [ ] **Actualización integrada de APK.** Automatizar, en la medida permitida por Android, la descarga, validación e inicio del proceso de instalación de una nueva versión desde la propia aplicación, sin exigir al usuario buscar el archivo manualmente ni desinstalar Minori. Conservar el identificador de paquete, la firma compatible y el versionado ascendente para permitir la actualización sobre la instalación existente sin pérdida de datos. Evaluar permisos de instalación desde orígenes externos y las confirmaciones exigidas por Android; no asumir que se puede instalar silenciosamente. Proteger la clave de firma y verificar la integridad y autenticidad de los APK antes de instalarlos.
- [ ] **Apertura de enlaces de Minori en Android.** Implementar y probar el flujo de invitaciones a compromisos descrito arriba, con retorno al enlace tras autenticarse, alternativa web y las mismas validaciones de expiración, uso único y autorización en la API.

### Otras funcionalidades y verificaciones por completar

- [ ] Integración bancaria Okaname y sincronización de productos/movimientos.
- [ ] Importación de cartolas y estados de cuenta bancarios mediante plantillas; evaluar lectura asistida por IA posteriormente.
- [ ] Facturación y conciliación bancaria automáticas, conciliación de pagos por cuota, importes variables por cuota e indicadores de mora y bloqueo confirmados.
- [ ] Mantener y ampliar el calendario de días hábiles (feriados nacionales móviles cubiertos inicialmente para 2026–2027); validar reglas de cada banco y completar pruebas de calendarios y suscripciones en PostgreSQL/navegador.
- [ ] Beneficios reales por fecha y producto financiero vinculado, con fuentes y elegibilidad verificadas.
- [ ] Presupuestos y metas.
- [ ] Recuperación de cuenta, persistencia híbrida/offline y sincronización voluntaria (alcance por definir).
- [ ] Completar pruebas integrales en navegador/PostgreSQL, revisión de accesibilidad, seguridad y preparación para uso público. La reactivación de los flujos legales queda pendiente antes de una publicación pública.


## Flujos funcionales prioritarios para uso personal (19-12-2026)

- [x] **Saldo de referencia y movimientos históricos.** Registrar por producto (cuentas de depósito, tarjetas, líneas y efectivo) el saldo o cupo utilizado observado y su fecha de referencia. Los movimientos ya incluidos en ese valor deben conservarse en el historial y estadísticas sin volver a aplicarse al saldo; los posteriores deben ajustarlo normalmente. Resolver explícitamente los movimientos del mismo día, la conciliación de saldos, las correcciones de movimientos y cada lado de una transferencia según la referencia de su producto. Mostrar el efecto al registrar o editar y persistir la referencia y el criterio de inclusión en PostgreSQL, con validación en API.
- [x] **Compras con tarjeta en cuotas.** Permitir registrar monto original, número de cuotas, modalidad con/sin interés, monto financiado y primera fecha de pago. Contemplar compras históricas parcialmente pagadas y cuotas pendientes, sin duplicar el cupo utilizado ya informado. Distinguir la compra del calendario de pagos, aplicar el monto financiado al cupo según corresponda y proyectar únicamente las cuotas pendientes por ciclo y vencimiento, sin duplicar estados de cuenta confirmados ni pagos. Persistir el plan de cuotas y sus vínculos en PostgreSQL y validar en API; contemplar diferencias de redondeo y correcciones.
- [x] **Vinculación de movimientos con compromisos y abonos reales.** Permitir elegir un compromiso compatible al registrar o editar un movimiento y asignar un abono total o parcial; mantener la consulta de historial en el compromiso, sin selector de movimientos. Mantener un historial de abonos vinculados, saldo pendiente y estado; contemplar excedentes, devoluciones y correcciones conforme a [reglas financieras](financial-rules.md). Un movimiento no puede contar dos veces ni afectar dos veces el saldo del producto; aplicar el vínculo y la actualización del compromiso de forma atómica y por propietario en API/PostgreSQL. La simulación de abonos no sustituye este flujo.

- [ ] Verificar la migración FinancialFlows en PostgreSQL y el flujo completo en navegador; la conciliación automática de pagos bancarios por cuota y el registro de importes variables por cuota siguen pendientes.

## Histórico de implementación

Las siguientes fases documentan decisiones y entregas anteriores; las funcionalidades vigentes y los pendientes se consultan en las secciones anteriores. Algunos elementos de prototipo fueron reemplazados por la API y el modelo relacional actual.

### Entrega de interfaz inicial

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

### Fase 1: privacidad, alcance y modelo comercial

- [x] Levantamiento de decisiones iniciales ([privacy.md](privacy.md)): objetivo internacional, público mayor de edad con autodeclaración, correo sin verificación obligatoria para alta/uso ordinario, alias obligatorio, sincronización local opcional, ingreso manual, sugerencias y estadísticas anónimas, soporte excepcional, freemium y posible publicidad sin cesión de datos, beta privada → pública → comercial.
- [x] Responsable previsto confirmado a título personal y borradores v0.2 de política/condiciones incorporados en las rutas públicas, con sus textos fuente descargables; no son políticas vigentes ni se ha publicado una versión de producción.
- [ ] Completar identificación contractual, contacto oficial/operativo, formalización comercial y tributaria, mercados habilitados y proveedores; HostGator São Paulo es candidato, no decisión de contratación. Evaluar transferencias internacionales y eventual cambio de responsable si se constituye una entidad.
- [ ] Validar evaluación jurídica/de riesgos, suficiencia de autodeclaración de edad según mercados, bases de tratamiento y eventual evaluación de impacto, diseño de recuperación y control del correo para operaciones sensibles.
- [ ] Cerrar contrato de persistencia híbrida, alcance offline/cuenta, ciclo de sincronización/borrado y controles de soporte; detallar sugerencias, anonimización, preferencias de correo, retención y publicidad si se decide incorporar.
- [ ] Revisar alcance y permisos de compromisos compartidos mediante invitación antes de construir o habilitar funcionalidad; adjuntos y Okaname quedan fuera del lanzamiento inicial.
- [ ] No habilitar beta con datos reales hasta completar comprobación de privacidad, autenticación, autorización, infraestructura y seguridad. No presentar el levantamiento como acreditación de cumplimiento.

### Prueba de persistencia local

- [x] Cuentas ficticias creadas desde cero, declaración 18+, aceptación de borradores v0.3 y sesión local.
- [x] Finanzas persistentes en localStorage, alta con efectivo base de $0 y catálogo de categorías base aprovisionado automáticamente, sin movimientos de ejemplo; separación funcional por ID, exportación, reset y eliminación local.
- [ ] Autenticación segura, recuperación, sincronización, protección de finanzas y verificación de derechos reales: bloqueo de publicación con datos reales.

- [x] Alta/edición manual de productos, estrella predeterminada en cards, personalización visual y asociación de líneas a cuentas de depósito. Cupos CLP/USD, fechas y montos facturados/pago mínimo manuales de tarjetas; ciclos y conciliación de estados de cuenta automáticos pendientes.
- [x] Módulo Facturación de tarjetas: estados de cuenta manuales por cierre, historial, filtro mensual, total por moneda, fechas de pago y próximos cierres informados. Pendientes: facturación y conciliación bancaria automáticas, mora y bloqueos confirmados.

### API y dominio completo (pendiente)

- Autenticación y autorización real multiusuario, PostgreSQL para cuentas/sincronización opcional, repositorio local, transacciones, migraciones, pruebas de aislamiento y de sincronización, contratos OpenAPI.
- [ ] Aprovisionar automáticamente el catálogo completo de categorías y subcategorías base de cada cuenta nueva en el alta de la API, junto con el efectivo de $0 CLP, de forma transaccional e idempotente, por propietario. Disponible desde el primer acceso sin botón ni petición adicional; conservar los datos existentes al vincular/sincronizar. Ver criterios de aceptación en [architecture.md](architecture.md).
- Cálculos financieros consistentes, historial y todas las reglas de cuotas, recurrencia, abonos, excedentes, devoluciones, conciliación y cambios/anulación, categorías/subcategorías, reglas por texto y tarjeta PNG. Completar primera versión v1.0.
- Gestión real de derechos y consentimientos, texto legal y políticas operativas revisadas, gestión de incidentes y respaldo.
- Despliegue Docker Compose, HTTPS y recuperación; verificar producción y publicación Git.

### Futuro

Integración Okaname, estados de cuenta/ciclos y facturación, presupuestos, metas, compromisos colaborativos y app móvil nativa. Reutilizar contratos y design tokens, no asumir reutilización literal del DOM en móvil.

### Primer incremento API

- [x] Proyecto ASP.NET Core 10, modelo inicial de cuentas/sesiones, migración y documentación OpenAPI.
- [x] Cliente React de cuenta optativo en Development, con datos financieros locales independientes.
- [ ] Verificar integración contra PostgreSQL y en navegador; completar requisitos de seguridad y privacidad de cuenta real.
- [ ] Diseñar e implementar el contrato de sincronización voluntaria y recursos financieros con validaciones de servidor.

### Persistencia directa en API (módulos disponibles)

- [x] Cliente React de cuenta y finanzas conectado exclusivamente a API.
- [x] Comandos financieros de productos, preferencias, categorías, movimientos, compromisos, facturación, reset y eliminación.
- [x] Agregado PostgreSQL con revisión y migración inicial; Compose y Dockerfile multietapa.
- [ ] Ejecutar prueba integral en Docker, confirmar migración, persistencia tras reinicio y funcionamiento interactivo.
- [ ] Evaluar normalización por entidad y escalabilidad; seguridad y cumplimiento de producción, sincronización híbrida, abonos y colaboración.
