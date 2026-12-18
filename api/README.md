# API de Minori — aplicación con PostgreSQL

ASP.NET Core 10, EF Core 10, PostgreSQL 18 y React/TypeScript. La fase actual utiliza **exclusivamente la API para cuentas y finanzas de prueba**. Los datos de la anterior demostración local no se importan automáticamente. No se habilitan registros reales ni despliegue público.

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
| POST | /auth/register | Registro, confirmaciones y sesión inicial |
| POST | /auth/login | Credenciales y sesión |
| GET | /auth/session | Sesión y perfil |
| POST | /auth/logout | Revoca la sesión |
| GET | /account | Perfil y evidencia de prueba |
| PATCH | /account/alias | Modifica alias |
| PATCH | /account/analytics | Preferencia simulada, sin telemetría |
| DELETE | /account | Elimina cuenta, sesiones y perfil financiero |
| GET | /finance | Agregado financiero y revisión |
| POST | /finance/commands | Ejecuta una operación y devuelve agregado actualizado |

## Contrato financiero

El agregado contiene productos, instrumentos, movimientos, categorías, compromisos, estados de tarjetas y preferencia de producto. La API almacena el agregado tipado como JSONB en `financial_profiles` (PK/FK AccountId, Revision y DataJson). Se utiliza un único agregado por propietario para aplicar operaciones de forma atómica; los recursos no tienen tablas SQL individuales en este incremento. Los importes son enteros exactos de hasta 9.007.199.254.740.991 en unidades menores. La revisión es un token EF de concurrencia: una escritura obsoleta devuelve 409 y la interfaz recupera el estado actual, sin reintentar automáticamente.

No se acepta reemplazo completo del perfil desde el cliente; únicamente estos comandos:

| kind | Parámetros adicionales |
| --- | --- |
| save-product | product |
| default-product | productId |
| save-category | category |
| delete-category | categoryId |
| base-categories | ninguno |
| create-movement | transactions (uno o un par vinculado) |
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

Despliegue privado local (Development, HTTP loopback, cookie sin Secure solo en ese entorno). Pendientes seguridad de producción, HTTPS público, recuperación/verificación de correo, auditoría, backups, rendimiento de grandes perfiles y conciliación bancaria; el almacenamiento híbrido opcional, beneficios de fuente verificada, Okaname, abonos y colaboración permanecen fuera de este incremento. No utilizar datos reales ni exponer el puerto de desarrollo a internet.
