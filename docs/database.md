# Modelo relacional PostgreSQL de Minori

Desde la migración `20261219140000_NormalizeFinance`, la información financiera se guarda en filas y columnas tipadas; `financial_profiles` conserva únicamente la PK/FK del usuario y la revisión. No conserva un documento JSONB. Las tablas se crean por migración, nunca bajo demanda. El JSON sigue siendo el formato de transporte de la API, no el almacenamiento.

## Diagrama entidad-relación

```mermaid
erDiagram
    accounts ||--o{ account_sessions : autentica
    accounts ||--o| financial_profiles : posee
    financial_profiles ||--o{ financial_products : contiene
    financial_profiles ||--o{ categories : clasifica
    financial_profiles ||--o{ commitments : contiene
    financial_profiles ||--o| financial_preferences : configura
    financial_products ||--o| product_balances : saldo
    financial_products ||--o{ credit_limits : cupos
    financial_products ||--o| product_appearances : aspecto
    financial_products ||--o{ financial_instruments : instrumentos
    financial_products ||--o{ current_statement_amounts : ultimo_cierre
    financial_products ||--o{ credit_statements : historial
    credit_statements ||--o{ credit_statement_amounts : importes
    financial_products ||--o{ transactions : registra
    financial_products o|--o{ financial_products : deposito_vinculado
    financial_products ||--o{ financial_preferences : predeterminado
    categories o|--o{ categories : padre_hija
    categories o|--o{ transactions : clasifica
    categories o|--o{ commitments : clasifica
    financial_products o|--o{ commitments : tarjeta_asociada
    commitments o|--o{ transactions : abono_o_devolucion
    transactions o|--o| transactions : contraparte
    commitments ||--o{ commitment_due_items : vencimientos
    commitments ||--o| commitment_schedules : programacion
    accounts {
        uuid Id PK
        string Email UK
        string Alias
        string PasswordHash
    }
    account_sessions {
        string TokenHash PK
        uuid AccountId FK
        timestamptz ExpiresAt
    }
    financial_profiles {
        uuid AccountId PK, FK
        bigint Revision
    }
    financial_products {
        uuid account_id PK, FK
        text id PK
        text name
        text type
        text institution_code
        text linked_deposit_account_id FK
        integer billing_day
        integer payment_day
        date last_billing_date
        date payment_due_date
        date balance_reference_date
    }
    product_balances {
        uuid account_id PK, FK
        text product_id PK, FK
        text currency
        bigint minor
    }
    credit_limits {
        uuid account_id PK, FK
        text product_id PK, FK
        text currency PK
        bigint limit_minor
        bigint used_minor
        bigint available_minor
    }
    product_appearances {
        uuid account_id PK, FK
        text product_id PK, FK
        text background_color
        text accent_color
        text text_color
        text text_color_mode
        text pattern
    }
    financial_instruments {
        uuid account_id PK, FK
        text id PK
        text product_id FK
        text type
        text name
    }
    current_statement_amounts {
        uuid account_id PK, FK
        text product_id PK, FK
        text currency PK
        bigint billed_minor
        bigint minimum_payment_minor
    }
    credit_statements {
        uuid account_id PK, FK
        text product_id PK, FK
        date billing_date PK
        date due_date
    }
    credit_statement_amounts {
        uuid account_id PK, FK
        text product_id PK, FK
        date billing_date PK, FK
        text currency PK
        bigint billed_minor
        bigint minimum_payment_minor
    }
    categories {
        uuid account_id PK, FK
        text id PK
        text parent_id FK
        text name
        text uses
        text color
        text icon
    }
    transactions {
        uuid account_id PK, FK
        text id PK
        text product_id FK
        text category_id FK
        text counterpart_id FK
        text commitment_id FK
        date date
        text currency
        bigint minor
        text kind
        text source
        boolean included_on_reference_date
        integer installment_count
        integer installment_paid
        bigint financed_minor
        date first_payment_date
        bigint linked_minor
        boolean is_refund
    }
    commitments {
        uuid account_id PK, FK
        text id PK
        text category_id FK
        text card_product_id FK
        text direction
        text currency
        text type
        text name
    }
    commitment_due_items {
        uuid account_id PK, FK
        text commitment_id PK, FK
        text id PK
        date date
        bigint amount_minor
        bigint paid_minor
    }
    commitment_schedules {
        uuid account_id PK, FK
        text commitment_id PK, FK
        date first_date
        integer frequency_every
        text frequency_unit
        text end_kind
        integer end_count
        date end_date
    }
    financial_preferences {
        uuid account_id PK, FK
        text default_movement_product_id FK
    }
```

El diagrama muestra los atributos principales; el DDL completo está en [`NormalizeFinance.sql`](../api/Minori.Api/Migrations/NormalizeFinance.sql). EF Core administra cuentas, sesiones, el perfil y el historial de migraciones; las tablas financieras y sus funciones se versionan mediante SQL explícito embebido en una migración EF. `__EFMigrationsHistory` es la tabla técnica añadida por EF, no una entidad del dominio.

## Reglas de almacenamiento

- Migración `20261219160000_FlexibleSchedules`: `financial_products.billing_mode` y `payment_mode` (`text`, valores `fixed/business/variable`, opcionales). `commitment_schedules.end_kind` admite `indefinite`; `end_date` registra el término de una suscripción finalizada. Las funciones relacionales extienden la lectura y escritura sin introducir otra tabla de agregados JSONB. Revertir exige resolver antes las recurrencias indefinidas existentes.

- Migración `20261219150000_FinancialFlows`: `financial_products.balance_reference_date` (`date`); `transactions.included_on_reference_date` (`boolean`), `installment_count`, `installment_paid` (`integer`), `financed_minor` (`bigint`), `first_payment_date` (`date`), `commitment_id` (`text`), `linked_minor` (`bigint`), `is_refund` (`boolean`). La FK `(account_id, commitment_id)` impide cruzar propietarios; los campos opcionales de cada plan/vínculo son coherentes mediante restricciones. Un movimiento vinculado es el registro del abono o devolución; no se duplica el movimiento. Los campos de saldo y vencimientos se actualizan dentro de la transacción existente. Las filas antiguas mantienen los nuevos campos nulos hasta su configuración.

- Todas las tablas financieras poseen FK `account_id` a `financial_profiles`; las referencias entre recursos incluyen el mismo `account_id`. Los IDs ya emitidos por el dominio no se reemplazan. Las FK financieras diferibles permiten editar pares de transferencias y desvincular categorías de manera atómica. El borrado del propietario elimina todos sus registros mediante cascada.
- Fechas civiles `date`, montos enteros `bigint` en unidades menores, cupos disponibles no negativos, efectivo único por propietario, y claves compuestas para monedas, cierres históricos y vencimientos. Los índices cubren propietario/fecha, producto/fecha y clasificaciones. La posición conserva el orden de las colecciones del contrato.
- El cierre vigente conserva las fechas observadas en el producto y los importes por moneda en `current_statement_amounts`; el historial fechado usa otras dos tablas. Se distingue una colección opcional ausente de una explícitamente vacía. Un compromiso sin fecha conserva `NULL`.
- El catálogo de instituciones sigue como recurso estático con selección libre; el producto conserva el código y nombre observado. El catálogo base de categorías genera filas editables por propietario durante el alta. No se inventan tablas de pagos individuales, importación bancaria o beneficios mientras no exista su contrato; el modelo actual de compromisos solo conserva el total abonado de cada vencimiento.
- `minori_read_finance` reconstruye en lectura el contrato existente por propietario; `minori_write_finance` transforma un agregado validado por el servidor en filas, inserta/actualiza solo las distintas y elimina las ausentes. Son funciones de persistencia, no endpoints. La revisión se incrementa condicionalmente en la misma transacción que las escrituras. Los comandos de la API continúan verificando las reglas financieras; no editar tablas directamente desde Railway salvo migraciones controladas.
- La API sigue leyendo el perfil completo y enviando un agregado a la función de escritura, aunque no se almacene como documento. La paginación, consultas específicas por módulo y concurrencia por recurso se pueden implementar posteriormente sin migrar de nuevo desde JSONB.

## Despliegue y reversión

1. Respaldar PostgreSQL y verificar que la copia sea restaurable. Detener escrituras de la versión anterior antes de migrar; no ejecutar simultáneamente dos versiones incompatibles del esquema.
2. La nueva imagen aplica la migración EF de arranque: crea las tablas e índices, importa cada JSONB, reconstruye y compara el documento con el original (incluidas listas, fechas nulas e IDs); si difiere o falla una FK, se aborta la transacción. Solo entonces elimina `DataJson`. No se modifican las revisiones, credenciales o sesiones.
3. Verificar la salud y los conteos. La migración descendente reconstruye el JSONB a partir de las filas antes de eliminar el nuevo esquema; requiere detener la versión nueva. Preferir la restauración verificada si una operación falla.

Las pruebas de migración usan únicamente datos ficticios y PostgreSQL descartable: aplicar migraciones hasta `ProductionLegalAcceptance`, ejecutar `api/tests/finance-migration-fixture.sql`, aplicar `NormalizeFinance`, ejecutar `api/tests/finance-relational-assertions.sql`; posteriormente revertir/reaplicar y ejecutar el smoke API. Nunca ejecutar esos fixtures en Railway.

La migración `20261219170000_LinkedOverdrafts` admite saldos de depósito firmados en el rango exacto del contrato JSON. Restricciones diferidas al cierre de la transacción verifican existencia de una línea activa vinculada en la misma moneda y propietario. La reversión requiere que no queden saldos negativos. No se modifica el cupo registrado como consecuencia de un saldo de depósito negativo.

La migración `20261219180000_CardStatuses` incorpora columnas opcionales `card_blocked` (boolean) y `card_delinquency` (text con valores permitidos) a financial_products, restringidas a tarjetas de crédito. Extiende las funciones relacionales de lectura/escritura con el mismo aislamiento por propietario; las tarjetas existentes conservan valores NULL (sin bloqueo informado, detección automática).

- Migración 20261219190000_CommitmentCards: añade commitments.card_product_id (text, nullable) e índice por cuenta y tarjeta, con FK compuesta (account_id,card_product_id) a financial_products y validación de tipo/moneda en dominio. Los registros existentes conservan su información sin tarjeta asociada; las funciones de lectura y escritura incorporan cardProductId.
