# API de Minori — aplicación con PostgreSQL

ASP.NET Core 10, EF Core 10, PostgreSQL 18 y React/TypeScript. El servicio utiliza **exclusivamente la API para cuentas y finanzas**. Los datos de los antiguos perfiles locales no se importan automáticamente. Configuración de alojamiento en [Render](../docs/deployment.md).

La imagen Docker inicia por defecto con `--migrate-and-run` (migraciones idempotentes y luego servidor). `--migrate` mantiene el modo de ejecución independiente sin HTTP. Compose utiliza ese modo en su servicio temporal y luego arranca HTTP sin duplicarlo. En Render manual se deja Docker Command vacío; la inicialización registra su avance y falla con código 1 si PostgreSQL no responde, las migraciones fallan o transcurre el límite de cancelación de 120 segundos.

## Inicio con Docker

Desde la raíz de Minori, con Docker Desktop iniciado y PowerShell 7:

```powershell
pwsh -File api/start.ps1
```

El script crea si falta `api/.env.local` (ignorado por Git) con una contraseña aleatoria de desarrollo; construye las imágenes, inicia PostgreSQL, aplica las migraciones en un servicio temporal y levanta el contenedor de aplicación. Si ya existe el volumen de PostgreSQL con una contraseña previamente configurada, introduce **esa misma contraseña** antes del primer inicio mediante la variable MINORI_DB_PASSWORD (solo caracteres alfanuméricos, guion y barra baja para este script).

Abre **http://127.0.0.1:5090**. El frontend compilado lo sirve ASP.NET Core y consume `/api/v1` del mismo origen. PostgreSQL no publica puertos en el host; el volumen `minori_pgdata` conserva la información al detener y recrear los contenedores. El puerto de la interfaz está limitado a loopback. El servicio migrate termina tras aplicar las migraciones: no necesita quedar ejecutándose.

```powershell
docker compose --env-file api/.env.local -f api/compose.yaml ps -a
docker compose --env-file api/.env.local -f api/compose.yaml logs app migrate
docker compose --env-file api/.env.local -f api/compose.yaml stop
```

No eliminar el volumen ni el archivo de entorno si se desea conservar la base de datos. La persistencia de volumen no sustituye respaldos ni restauraciones verificadas. Al modificar código, volver a ejecutar el script para reconstruir y aplicar migraciones pendientes.

## Desarrollo de frontend

Con el contenedor activo, también puedes ejecutar `cd frontend; npm ci; npm run dev`. Vite sirve la interfaz en su puerto y reenvía /api a 127.0.0.1:5090. No requiere variables VITE_ACCOUNT_API ni usa localStorage para las finanzas. La preferencia de tema es local y los borradores no guardados permanecen en memoria.

## Contrato de cuenta

OpenAPI: http://127.0.0.1:5090/openapi/v1.json (solo desarrollo). JSON camelCase. Errores con códigos HTTP y Problem Details. La cookie contiene un token aleatorio de sesión y el servidor guarda su hash, con expiración absoluta de ocho horas. Las escrituras requieren `X-Minori-Request: 1`; no se permite CORS. Las operaciones de cuenta y finanzas requieren `X-Minori-Owner` con el ID esperado por la interfaz, comparado con el usuario de la cookie. Nunca selecciona datos de otro propietario.

| Método | Ruta bajo /api/v1 | Función |
| --- | --- | --- |
| GET | /health | Conectividad de API y PostgreSQL |
| POST | /auth/register | Registro y sesión inicial |
| POST | /auth/login | Credenciales y sesión |
| GET | /auth/session | Sesión y perfil |
| POST | /auth/logout | Revoca la sesión |
| GET | /account | Perfil y fecha de creación |
| PATCH | /account/alias | Modifica alias |

| DELETE | /account | Elimina cuenta, sesiones y perfil financiero con confirmación de contraseña |
| GET | /finance | Agregado financiero y revisión |
| POST | /finance/commands | Ejecuta una operación y devuelve agregado actualizado |
| GET | /okaname | Devuelve el último estado de Okaname del propietario configurado |
| POST | /okaname/refresh | Lee de Okaname y guarda el estado observado; no inicia una conexión bancaria |
| POST | /okaname/reconcile | Propone o aplica la conciliación de la lectura guardada con el agregado financiero |
| GET | /okaname/connector | Estado del conector `live` para el propietario configurado y lista de intentos y vínculos |
| POST | /okaname/connector/intents | Crea un intento y devuelve su ID, la llave pública y el token temporal del SDK |
| POST | /okaname/connector/intents/{intentId}/complete | Canjea el intento propio después de la sincronización inicial y guarda el vínculo cifrado |

`POST /okaname/reconcile` recibe `snapshotAt`, `revision`, `apply` (opcional, `false` por defecto) y los mapas opcionales `products` y `movements`. Cada mapa asocia un ID de Okaname a un ID de Minori o a `new`. Una lectura o revisión obsoleta devuelve 409. Si hay coincidencias que requieren una decisión, devuelve sus opciones con `ready: false`. Con un plan completo y `apply: true`, guarda el agregado, avanza la revisión y devuelve `applied: true`. La ruta está limitada al propietario configurado en Okaname.

Las rutas del conector requieren la sesión y `X-Minori-Owner` del propietario configurado. La finalización devuelve `pending: true` mientras Okaname espera la sincronización y `pending: false` cuando el token queda guardado. Repetir la finalización de un intento completado devuelve el mismo estado. Las respuestas del conector nunca incluyen el token permanente del banco. Ver [habilitación en producción](../docs/okaname.md#vincular-un-banco-en-live-desde-cuentas).

<!-- Contrato legal anterior, suspendido durante el uso privado:
El alta requiere adult, terms, privacy y legalVersion 1.0; no existe testOnly. /auth/login devuelve 428 tras verificar las credenciales cuando falta la aceptación 1.0; volver a enviar credenciales y terms, privacy y legalVersion para registrar la aceptación con fecha propia. No se elevan las evidencias antiguas a versión 1.0. DELETE /account requiere el JSON con password y el propietario esperado. No se recopila analítica.
-->

Durante el uso privado, POST /auth/register recibe email, alias, password y confirmation; POST /auth/login recibe email y password. GET /account retorna profile y createdAt, sin evidence. No se exige declaración de edad, consentimiento ni renovación (428). Las columnas legales permanecen en PostgreSQL, las versiones de cuentas nuevas quedan vacías y LegalAcceptedAt es null; no se modifican evidencias previas. El contrato anterior debe reactivarse de forma coordinada con el frontend y revisarse para cuentas creadas durante la suspensión. DELETE /account mantiene password y propietario esperado. No se recopila analítica.

## Contrato financiero

El agregado contiene productos, instrumentos, movimientos, categorías, compromisos, estados de tarjetas y preferencia de producto. La API persiste las entidades en tablas relacionales normalizadas, con claves compuestas por propietario y una revisión en `financial_profiles`. El agregado JSON es únicamente el contrato de transporte, reconstruido desde las filas. Ver [modelo y migración](../docs/database.md). Los importes son enteros exactos de hasta 9.007.199.254.740.991 en unidades menores. La revisión es un control de concurrencia mediante actualización SQL condicional dentro de la transacción: una escritura obsoleta devuelve 409 y la interfaz recupera el estado actual, sin reintentar automáticamente.

No se acepta reemplazo completo del perfil desde el cliente; únicamente estos comandos:

| kind | Parámetros adicionales |
| --- | --- |
| save-product | product |
| default-product | productId |
| save-category | category |
| delete-category | categoryId |
| base-categories | ninguno |
| create-movement | transactions (uno o un par vinculado) |
| import-kane-expenses | `transactions` (1 a 1000 gastos `kane` en CLP o USD, ID `kane-<id>`), `kaneCards` y `kaneDeposits` opcionales (hasta 100 productos en total, con lectura y gastos en el lote). Cada depósito tiene `account` (`kane-account-<id>`) y puede incluir `linkedLine` (`kane-line-<id>`) si su saldo es negativo. `preview: true` simula el lote sin avanzar la revisión |
| edit-movement | movementId, edit |
| create-commitment | commitment |
| record-statement | productId, statement, editingDate opcional |
| reset | ninguno |

Todos incluyen revision. El servidor valida tipos, montos, moneda, categorías, propiedad y fechas y calcula los saldos/cupos por movimientos o diferencias de edición; los ajustes manuales de saldo/cupo son explícitos en save-product. Aprovisiona efectivo y catálogo base al registrar. Una cuenta previa del primer incremento recibe un perfil financiero vacío con categorías base al acceder por primera vez; no lee datos del navegador. El borrado de categoría limpia referencias sin borrar registros; el reset conserva efectivo de $0 sin categorías y la eliminación de cuenta elimina el agregado mediante FK en cascada.

Los archivos de catálogo en Finance/base-categories.json e institutions.json son derivados de los catálogos frontend; las pruebas comprueban equivalencia. Las proyecciones, calendario, filtros, cálculos visuales y formato siguen derivándose en el frontend de los registros obtenidos de API, sin persistir simulaciones.

## Verificación

```powershell
dotnet run --project api/tests/FinanceTests
pwsh -File api/tests/smoke.ps1
```

La primera prueba verifica reglas de dominio sin DB. La segunda necesita Docker y una DB de desarrollo: crea dos cuentas ficticias, prueba la propiedad de registros, revisiones, persistencia tras volver a autenticar, y elimina las cuentas de prueba.

## Alcance y límites

Web Service Production sobre HTTPS de Render y PostgreSQL privado; Compose local mantiene Development y HTTP loopback únicamente. No se incluyen recuperación o verificación de correo, almacenamiento híbrido, beneficios verificados, Okaname, abonos ni colaboración. Los controles operativos, revisión jurídica y pruebas integrales se documentan en deployment.md.
