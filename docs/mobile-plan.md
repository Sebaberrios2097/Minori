# Plan de desarrollo de Minori para Android

> Propuesta técnica del 19-12-2026, pendiente de aprobación. No representa funcionalidades implementadas ni asigna una versión comercial. Fuente de alcance: [roadmap](roadmap.md), sección Aplicación móvil Android.

## 1. Objetivo y alcance

Construir un cliente Android instalable, independiente de la interfaz web, conectado a la misma API de Minori. Una persona podrá iniciar sesión con la misma cuenta, consultar sus datos existentes, registrar movimientos en el teléfono y continuar en la web sin migrar, duplicar o importar información. PostgreSQL y ASP.NET Core seguirán siendo el único sistema de persistencia y autorización financiera. La aplicación se distribuirá inicialmente fuera de Google Play, para uso privado, mediante APK firmado y GitHub Releases.

La primera entrega móvil incluirá los módulos financieros actualmente disponibles en web, consulta de actualizaciones e instalación asistida. El desarrollo puede producir APK internos desde la primera fase; una invitación a compromisos solo se habilitará cuando exista el flujo completo en API y web. No se incluirán todavía Okaname, importación bancaria automática, beneficios reales, presupuestos/metas, almacenamiento financiero offline, notificaciones push ni inicio con Google. Son evoluciones independientes del roadmap; Google no es requisito para empezar.

## 2. Stack propuesto

| Componente | Elección propuesta |
| --- | --- |
| Aplicación | React Native + TypeScript estricto, con Expo y builds de desarrollo propios (no depender de Expo Go) |
| Navegación | Expo Router, rutas autenticadas, pestañas y pantallas modales nativas |
| Funciones Android específicas | Módulo nativo Kotlin para actualizar APK mediante APIs de Android; configuración de App Links mediante proyecto/config plugin |
| Compilación | Android Studio, SDK/JDK compatibles con versiones fijadas de React Native/Expo, Gradle Wrapper; compilación local y en CI, sin requerir EAS de pago |
| Datos | Cliente HTTP tipado, contratos comunes, autoridad ASP.NET Core, PostgreSQL existente; consultar al servidor por HTTPS |
| Distribución | GitHub Actions, GitHub Releases, APK universal firmado y metadatos de actualización |

React Native permite aprovechar los conocimientos de React/TypeScript y extraer el dominio puro existente sin reutilizar componentes DOM. Expo facilita navegación y módulos nativos; el actualizador requiere código Android propio y una compilación nativa. Kotlin/Jetpack Compose es una alternativa si el prototipo de integración nativa revela limitaciones, pero exigiría trasladar las reglas TypeScript o mover más cálculos al servidor. Un WebView sería rápido, pero no es la propuesta de cliente nativo del roadmap. No se fijan todavía versiones de SDK ni Android mínimo: comprobar el dispositivo objetivo y compatibilidad al iniciar la fase técnica (evaluar Android 8/API 26 o posterior según dependencias efectivas).

## 3. Arquitectura dentro del monorepositorio

```text
Minori/
  api/                       # ASP.NET Core 10 + PostgreSQL; única autoridad
  frontend/                  # React web existente; despliegue actual intacto
  mobile/                    # Android React Native + Expo
    app/                     # Navegación y pantallas
    src/                     # UI nativa, estado, adaptadores de red y sesión
    modules/apk-updater/     # Integración Kotlin de descarga/verificación/instalación
    assets/                  # Recursos propios de Android
  packages/
    domain/                  # TS puro: formato, calendario, proyección, reglas de presentación
    contracts/               # DTOs de API y comandos compartidos
    design-tokens/           # Tokens de marca, tema y recursos reutilizables
  .github/workflows/         # CI web/API y CI/release Android independientes
  docs/
```

Estructura objetivo, no existente todavía. Extraer progresivamente desde `frontend/src/domain`, `frontend/src/data/account-api.ts` y `frontend/src/styles/tokens.css` al comprobar que no hay dependencias DOM. Mantener adaptadores HTTP/sesión específicos por plataforma; no copiar todos los archivos web. El código puro compartido debe tener pruebas de equivalencia y un esquema de dependencias/lockfiles que no rompa Docker ni Vite. Actualizar Dockerfile/contexto de build si una extracción cambia las rutas requeridas por web. Android se compila por separado, no dentro de la imagen del servidor.

### Contrato y sesión

- Los endpoints existentes cubren cuenta (`/api/v1/auth/*`, `/api/v1/account`) y finanzas (`GET /api/v1/finance`, `POST /api/v1/finance/commands`), con agregado y revisión. Auditar `FinanceCommand`, OpenAPI y código real de API antes de extraer tipos: el README histórico no enumera todos los comandos nuevos.
- La web usa cookie de sesión HttpOnly, caducidad absoluta de ocho horas, `X-Minori-Request: 1` y `X-Minori-Owner`. El nuevo cliente utilizará una URL HTTPS configurable por ambiente, con almacén de sesión nativo protegido. Primero prototipar compatibilidad de cookie/sesión usando transporte nativo y comprobar su revocación/expiración; si no resulta adecuado, añadir un contrato móvil explícito de sesión revocable con credencial opaca de corta duración almacenada mediante Android Keystore y renovar solo si se diseña y prueba el protocolo. No añadir JWT por conveniencia, guardar contraseñas ni desactivar CSRF de web. Mantener la comprobación de propietario esperado, derivado de una sesión válida, sin permitir escoger otro propietario.
- En el cliente: estados de carga, 401 (reautenticar), 403 (sin autorización), 409 (recargar y revisar antes de confirmar de nuevo), 429 (pausa) y errores de conectividad. Ante una escritura de resultado incierto, consultar primero el agregado y resolver ambigüedad; no reenviar automáticamente un pago o transferencia. Evaluar comandos idempotentes en API antes de permitir reintentos transparentes.
- Sin conexión: indicar estado y permitir reintentar; nunca simular éxito, guardar operaciones financieras en una cola ni mostrar datos de otra cuenta. No persistir el agregado en almacenamiento local en esta primera etapa. Borradores en memoria, purgados al cerrar sesión o cambiar propietario. No registrar importes, notas, credenciales o tokens en logs.
- La app debe consultar al retomar su uso y después de cambios para reflejar web; la revisión detecta escrituras concurrentes. No hay conexión directa a PostgreSQL, sincronización offline ni dependencia del DOM. La API mantiene cálculo y validación de mutaciones; las proyecciones derivadas de lectura se comparten en TypeScript en vez de redefinirlas.

## 4. Experiencia móvil y módulos

Mantener el isotipo original, morado `#5720B3`, naranjo `#FC7A26`, magenta `#B92A8B`, fondos `#FAF8FE` y `#140B26`, colores semánticos y contraste de [diseño](design.md). No trasladar literalmente CSS ni la landing: abrir sesión o Inicio según estado. Barra inferior de cinco accesos con iconos y nombres accesibles: Resumen, Cuentas, Movimientos (central, destacado), Proyección y Compromisos; animación respetando movimiento reducido. Configuración y Facturación de tarjetas como pantallas secundarias de acceso claro. Formularios adaptados a teclado, botón Atrás, áreas seguras, gestos, textos ampliados y TalkBack. Tarjetas y miniaturas conservan su diseño personalizado; usar sheets o pantallas nativas para edición/detalle, preservando borradores al cerrar.

| Módulo | Alcance inicial | Criterio de aceptación |
| --- | --- | --- |
| Cuenta y configuración | Alta privada, inicio/cierre de sesión, alias, tema, exportación/reset cuando el contrato lo soporte, eliminación con confirmación | Misma cuenta en web y móvil, sin consentimiento ficticio, sin acceso tras revocación |
| Resumen | Saldo disponible, ingresos/gastos, categorías, vencimientos y compromisos | Comparación con web para mismo mes, moneda y revisión; saldo combinado separado |
| Cuentas | Depósitos, efectivo base, tarjetas de crédito y líneas vinculadas; detalle, alta/edición, conciliación, diseño y estrella | No desaparece el efectivo base; el sobregiro y cupo disponible respetan las reglas existentes |
| Movimientos | Ingreso, gasto, transferencia, detalle, edición, filtros, notas, categoría, cuotas y referencia histórica; regularizar sobregiros y vincular compromisos | No duplicar saldos; transferencia atómica; compras financiadas y pagos correctamente diferenciados |
| Categorías | Gestionar padres/hijas, usos, iconos y colores, filtros y eliminación | Seleccionar solo subcategorías compatibles (o sin clasificar); eliminar no borra movimientos |
| Compromisos | Gasto/ingreso, cuotas, recurrencias/suscripciones, sin fecha, edición, eliminación, abonos, excedentes y devolución, filtros y agrupación de colores | Vencimientos futuros visibles sin alterar totales del mes; historial y movimientos conservados |
| Facturación | Cierres reales manuales e historial, fechas de pago, mínimos, estados y ciclos flexibles | No inventar datos bancarios ni duplicar montos facturados con proyecciones |
| Proyección | Calendario, flujo futuro, cuotas pendientes, fechas de pago y simulaciones sin persistir | Igualdad con web, separado por moneda; simulación no altera datos reales |

Aplicar [reglas financieras](financial-rules.md) sin redefinirlas en Android. Ejemplos de prueba sintéticos: una cuenta con saldo observado de $50.000 CLP y gasto anterior incluido conserva el saldo; compra en ciclo 19/11–18/12 con pago 05/01 aparece en enero de Proyección; la regularización de un sobregiro traslada deuda a la línea sin duplicar gasto ni descontar dos veces el disponible; el excedente/devolución de compromiso no debe reabrir saldo por error. Usar fechas civiles de Santiago donde corresponde y unidades menores enteras; CLP con formato chileno, USD apartado, sin conversión implícita.

## 5. Distribución y actualizaciones mediante GitHub

### Publicación reproducible

Decisión del titular (22-12-2026): las pruebas se realizarán instalando un APK autónomo descargado directamente desde GitHub mediante un botón de la landing web. Las versiones de prueba serán `0.x` y tendrán `versionCode` creciente. Al abrir la app se comprobará automáticamente si hay una versión superior y se ofrecerá descargarla desde GitHub. La entrega definitiva será la versión `1.0`, con un APK universal `Minori.apk`; no se publicará como definitiva hasta terminar las pruebas. Se confirma el identificador `cl.byteseb.minori` para todas esas versiones y el origen de API `https://minori.byteseb.cl` alojado en Railway. La firma y el identificador deben mantenerse desde la primera distribución para poder actualizar las instalaciones. La compilación de desarrollo que requiere Metro es únicamente una comprobación técnica local.

Al cerrar las pruebas y validar la actualización a `1.0`, dejar esa versión como única descarga APK disponible del canal. El retiro de los APK de prueba será una operación explícita de cierre y conservará el historial necesario de cambios; no retirar la versión previa antes de comprobar la instalación de `1.0`.

La landing consulta la última release ordinaria del repositorio público `Sebaberrios2097/Minori` (se puede configurar otro origen web mediante `VITE_ANDROID_RELEASE_REPOSITORY`, argumento Docker del mismo nombre). El botón está deshabilitado hasta que GitHub informa ambos assets cargados, `Minori.apk` y `update.json`; luego descarga directamente el APK de esa release. Usar releases ordinarias Android con versiones `0.x` durante las pruebas para que `latest` resuelva a la versión instalable más reciente; las releases marcadas como prerelease no se utilizan con ese enlace. El actualizador nativo permite exclusivamente el repositorio confirmado.

1. Elegir el `applicationId` definitivo antes de distribuir el primer APK firmado (candidato `cl.byteseb.minori`, sujeto a confirmación). Registrar y custodiar el keystore de release, con copia cifrada fuera de Git; conservar firma compatible en todas las versiones. Separar ID/firma de desarrollo y producción. Nunca incluir claves, contraseñas, tokens o archivos de keystore en código, APK o logs.
2. CI para pull requests: tipos, pruebas comunes y Android debug. Workflow de publicación separado, activado por tag móvil (propuesta `android-vX.Y.Z`) o ejecución manual aprobada desde rama protegida. Usar versiones fijadas de herramientas y permisos mínimos; secretos de firma en entorno protegido de GitHub Actions y acceso solo para release. No firmar código de PR externos con esas claves. Validar frontend y API si cambian paquetes compartidos.
3. Generar APK universal de release firmado, verificar firma con `apksigner`, calcular SHA-256 y publicar notas y `update.json` como assets de GitHub Release. Incluir `versionName`, `versionCode` entero ascendente, nombre/ID del APK, tamaño, SHA-256 y compatibilidad mínima Android; registrar fuente/tag. Publicar la release estable solo cuando estén todos los assets correctos; no sobreescribir versiones. Mantener los APK en Releases, no dentro del historial Git. Las versiones de Android no obligan a cambiar la versión de web/API.
4. Usar `versionCode` para comparar, `versionName` para mostrar. Garantizar que la última release elegible corresponda al `versionCode` más alto publicado. Las releases `0.x` del canal de pruebas son instalables; `1.0` identifica la entrega definitiva. Las prereleases marcadas como tales en GitHub no se ofrecen por defecto.

### Acceso a releases

El titular hizo público temporalmente el repositorio existente `Sebaberrios2097/Minori`; se verificó acceso anónimo a sus metadatos. Será el canal de pruebas sin tokens en el APK ni la landing. Esta decisión permite descargar el cliente, pero no sustituye la autorización ni el aislamiento de la API. Si el repositorio vuelve a ser privado, deberá rediseñarse el acceso antes de ofrecer actualizaciones. Las alternativas siguientes se conservan como referencia.

El uso de los datos financieros de Minori sigue siendo privado. GitHub permite leer releases/assets públicos sin token, pero los de repositorios privados requieren autorización. Alternativas anteriores:

| Alternativa | Consecuencia |
| --- | --- |
| Releases en el repositorio privado existente | Recomendación inicial si solo se distribuirá a usuarios con acceso a GitHub. Evaluar un flujo GitHub autorizado por cada usuario con permisos de lectura mínimos; guardar credencial obtenida en ejecución de forma protegida, revocable y sin incrustarla en APK. Añade una autorización aparte de Minori. |
| Repositorio público separado solo para APK y versiones | Consulta directa anónima y simple, mientras el monorepositorio fuente permanece privado. Cualquier persona podría descargar el APK e inspeccionar su código compilado, aunque los datos dependan de la autorización de API. Requiere aprobación explícita y restringir efectivamente el acceso privado a Minori antes de publicar. No publicar código ni secretos del CI. |
| API intermediaria para descargas privadas | Un servicio autorizado podría resolver releases usando credenciales exclusivamente en servidor, sin pedir GitHub al usuario. Cambia el requisito del roadmap de consultar GitHub directamente; solo considerar si el titular aprueba ese cambio. |

Comprobar con una prueba real tanto la consulta como la descarga desde el móvil. Mantener las restricciones de registro y proteger la clave de firma; publicar el código no autoriza compartir datos financieros.

### Actualizador integrado

Al iniciar la aplicación, leer la versión instalada y consultar de forma asíncrona la última release estable de GitHub (endpoint `GET /repos/{owner}/{repo}/releases/latest`, con autorización cuando corresponda). Obtener el manifiesto del release, validar esquema, origen y `versionCode`; si hay una nueva versión compatible, mostrar diálogo con versión, cambios, tamaño y acciones Actualizar / Más tarde. Incorporar también búsqueda manual en Configuración; controlar tiempos, límites de GitHub y consultas repetidas. No bloquear el login ni el uso conectado por errores del actualizador; una incompatibilidad API debe comunicarla el propio contrato, no una respuesta inesperada de GitHub.

Al aceptar, descargar a almacenamiento privado temporal mediante HTTPS con progreso y cancelación, aplicar límites de tamaño, validar SHA-256, nombre de paquete (`applicationId`), versión real del APK y firma de proveedor esperada/compatible con la instalada; el hash de un asset del mismo release detecta corrupción, por sí solo no autentica al emisor. Rechazar urls inesperadas, APK alterados, firmas ajenas, paquetes distintos y downgrade. Delegar la validación de la instalación a Android mediante `PackageInstaller` (o mecanismo documentado equivalente), sin permisos generales de almacenamiento y sin exponer credenciales de GitHub ni enviarlas a destinos no autorizados en redirecciones.

Si no se permite instalar desde esa fuente, explicar el ajuste de Android, solicitar únicamente el permiso necesario (`REQUEST_INSTALL_PACKAGES` y pantalla de fuentes desconocidas según corresponda), volver a verificar y abrir la confirmación del instalador. No intentar instalar silenciosamente ni eludir la confirmación del usuario o restricciones del fabricante. Con firma e ID compatibles y versión superior, actualizar sobre la instalación existente sin desinstalar. El servidor conserva las finanzas; pueden requerirse reautenticación y reconstrucción del estado en memoria. Limpiar archivos temporales al cancelar/fallar/completar. Si hay un error en una release, corregir y publicar con un `versionCode` superior en vez de depender de un downgrade.

## 6. Invitaciones y Android App Links

Dependencia funcional: primero diseñar contrato de invitaciones/membresías y pantalla web de aceptación. Definir vigencia, alcance exacto de campos, identidad del destinatario, lectura/edición, revocación, abonos y efectos en la contabilidad. La API debe emitir tokens opacos de alta entropía con caducidad y consumo único atómico, autorizar al destinatario autenticado, no duplicar el compromiso y no ampliar permisos al resto de finanzas. No exponer token en logs ni datos financieros en URL o previsualizaciones.

Con el dominio HTTPS definitivo (candidato `minori.byteseb.cl`), usar una misma ruta web y Android, por ejemplo `/invitaciones/<token-opaco>`; configurar `intent-filter` verificable limitado a ese dominio/ruta y servir `/.well-known/assetlinks.json` sin redirecciones, con ID y huella SHA-256 de la firma de release. Si Android no tiene la app o no abre el enlace, la web procesa el mismo flujo. El móvil debe manejar el enlace en arranque y durante uso, conservar exclusivamente el contexto imprescindible de invitación mientras autentica y continuar tras login. No admitir redirecciones arbitrarias. Probar enlaces usados, vencidos, revocados, sesión incorrecta, reuso concurrente, arranque frío/caliente, aplicación no instalada y verificación de dominio. No marcar la función realizada hasta validar API, web y Android.

## 7. Fases y entregables

| Fase | Trabajo | Condición de salida |
| --- | --- | --- |
| 0. Preparación | Confirmar stack, SDK mínimo, dominio, ID, canal privado, acceso GitHub; auditoría de API y pendientes en [validación](validation.md); seleccionar dispositivo y entorno HTTPS de prueba independiente | Decisiones registradas y smoke de API con datos ficticios |
| 1. Base móvil | Crear proyecto y navegación, tokens, modo claro/oscuro, recursos; prototipo de sesión y módulo nativo de instalación/deep link; preparar workspace de paquetes compartidos | APK debug abre en emulador y un Android físico, login/lectura/logout aislados; prueba de viabilidad de actualización nativa |
| 2. Núcleo de uso diario | Contratos comunes, Inicio, cuentas y categorías, movimientos con referencia, cuotas y regularización | Registrar/rectificar desde móvil y verificar datos y saldos en web; probar conflictos 409 y dos propietarios |
| 3. Paridad financiera | Compromisos completos, facturación, calendario, proyección, ajustes y pruebas de equivalencia | Flujos prioritarios del roadmap disponibles en Android, resultados iguales a web y accesibilidad básica |
| 4. Distribución y actualización | Signing, CI GitHub Actions, Releases y consulta integrada; descarga, verificación, confirmación de instalación | APK interno firmado instalable y prueba de actualización real de N a N+1, sin desinstalar y conservando datos en API |
| 5. Compartición | API y web de invitaciones, App Links verificados y retorno tras sesión | Aceptación segura y única desde móvil/web y fallback comprobado; sin acceso a datos no compartidos |
| 6. Beta privada | Regresión Android y web/API, prueba física, seguridad, restauración, documentación de instalación y soporte | Entrega privada aprobada; registrar limitaciones, sin afirmar seguridad ni cumplimiento no verificados |

Fases 2 y 3 dependen del cliente y sesión de fase 1. El prototipo del instalador en fase 1 reduce el riesgo del requisito de actualización; el workflow de release puede prepararse mientras se completa la paridad. El trabajo de invitaciones añade backend/web y no bloquea el APK interno para pruebas, pero sí la finalización completa del bloque Android del roadmap. No asignar fechas ni versión hasta completar fase 0 y confirmar capacidad de desarrollo.

## 8. Verificaciones para aprobar cada release

- Frontend: `npm run test`, `npm run typecheck` y `npm run build`; API: `dotnet run --project api/tests/FinanceTests` y `api/tests/smoke.ps1` sobre PostgreSQL desechable, migraciones y persistencia. Móvil: tipos, pruebas unitarias compartidas, componentes y E2E instrumentadas en emulador y dispositivo real. Añadir tests de contrato y diferencias de resultados entre clientes. Sin datos ni credenciales reales en pruebas.
- Probar alta/entrada/salida, caducidad, cambio de perfil, ID manipulado, varios dispositivos, pérdida de conectividad durante lectura/escritura, 409, rotación de pantalla, suspensión/reanudación y cierre. Verificar que otro propietario no puede consultar o modificar datos ni obtener una invitación no autorizada.
- Probar saldos históricos, cuotas, ciclos y moneda, líneas/sobregiro, abonos y devoluciones, compromisos futuros/atrasados y eliminación sin pérdida de hechos. Comparar las mismas revisiones de web y móvil. No declarar una funcionalidad validada por existir en código o compilar.
- Instalar desde cero; actualización firmada N→N+1; release no disponible, sin conexión, APK corrupto, firma/paquete/versionado incorrectos, cancelación, falta de espacio, instalación denegada y regreso desde configuración del sistema.
- UI de ambos temas, pantallas pequeñas, escalado de fuente, TalkBack, teclado, acciones de cierre, reducción de movimiento y estados de error. No depender solo del color para estados importantes.
- Comprobar que la imagen Docker y el despliegue web/API conservan sus rutas, compatibilidad con versiones móviles anteriores y migraciones. Revisar exposición de registro y otros accesos privados, dependencias, gestión de secretos, respaldo y restauración antes de usar datos reales en beta. Reactivar y revisar el bloque legal antes de una publicación pública; no cambiarlo ahora.

## 9. Decisiones pendientes del titular

1. Confirmar dispositivos objetivo tras prototipo React Native + Expo con módulo Kotlin (API mínima 24).
2. Confirmados identificador definitivo `cl.byteseb.minori`, dominio HTTPS `https://minori.byteseb.cl` y Railway como alojamiento. Usar cuentas ficticias para las verificaciones.
3. Confirmado el repositorio público actual `Sebaberrios2097/Minori` como canal de descargas de prueba.
4. Custodiar la clave de firma y su copia de recuperación antes de emitir el primer APK de distribución; conservar la misma firma durante pruebas y versión 1.0.
5. Confirmar detalles de colaboración (vigencia de enlace, roles, campos autorizados, edición y revocación) antes de fase 5.

Fuentes técnicas de referencia: [React Native](https://reactnative.dev/docs/environment-setup), [Expo: código nativo](https://docs.expo.dev/faq/), [GitHub Releases](https://docs.github.com/en/rest/releases/releases), [assets](https://docs.github.com/en/rest/releases/assets), [Android: versión](https://developer.android.com/studio/publish/versioning), [firma](https://developer.android.com/studio/publish/app-signing), [permisos de instalación](https://developer.android.com/reference/android/content/pm/PackageManager#canRequestPackageInstalls()), [App Links](https://developer.android.com/training/app-links/troubleshoot). Verificar versiones y requisitos vigentes al implementar.

## Avance 22-12-2026

Se inicia la fase 1 con `mobile/` (Expo SDK 58.1.4 / React Native 0.88.2, ID de desarrollo provisional `cl.byteseb.minori.dev`). Hay una primera interfaz nativa de consulta para los cinco módulos principales con reutilización directa del dominio y contrato web, login/logout y transporte HTTP; no se modificó la API ni PostgreSQL. Se resolvió el bloqueo de npm, se fijaron las dependencias con lockfile y pasan las comprobaciones de Expo, TypeScript, pruebas de dominio y exportación Metro para Android. La configuración Gradle establece API mínima 24, objetivo 36 y compilación 37. Todavía se requiere la prueba física de sesión sobre HTTPS y no se cumple aún la condición de salida de fase 1. No se implementaron el actualizador nativo ni las invitaciones, ni se cambió la versión comercial. Ver [README Android](../mobile/README.md).
