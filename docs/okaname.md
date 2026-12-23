# Integración financiera con Okaname

## Uso en Minori

**Cuentas → Traer datos de Okaname** incorpora los productos vigentes y los movimientos ya registrados en las conexiones propias de Okaname Persona. La API de Minori lee `GET /api/me/products` y las páginas de `GET /api/me/transactions`. La lista de productos incluye saldos y cupos observados. Se conservan las configuraciones manuales y los cierres registrados en Minori. [Productos propios](https://okaname.ai/docs/api-reference/datos/listar-tus-productos.md) · [Movimientos propios](https://okaname.ai/docs/api-reference/datos/listar-tus-movimientos.md)

- Minori reconoce los registros importados por su identificador externo y ambiente. Puede asociar con un producto manual si coinciden el tipo, la institución y los últimos cuatro dígitos de forma inequívoca. Una asociación ambigua se informa y queda fuera del lote.
- Los cargos entran como gastos y los abonos como ingresos por el signo informado. La lectura Persona aporta los cargos y abonos, y deja indeterminado cuáles corresponden a traspasos propios. Minori conserva el tipo y la categoría de un movimiento existente cuando lo asocia de manera inequívoca por producto, fecha, monto y descripción. Las posibles duplicaciones quedan fuera del lote.
- Los movimientos importados cuentan de inmediato en los totales de su tipo. Se evita aplicarlos de nuevo al saldo o cupo informado por Okaname.
- La lectura y la escritura se completan por propietario. Una lectura incompleta deja el agregado anterior disponible. Repetir una importación conserva las identidades de los movimientos y evita duplicados.
- La conexión y la sincronización con el banco se administran en la consola de Okaname. El conector web de Minori, la lectura de imágenes y cierres bancarios y la conciliación interactiva se retiraron. Se conservan los datos históricos ya guardados.

## Configuración del servicio

Configurar las variables solo en el backend. En Railway se utiliza `live` con ambas llaves del mismo ambiente.

| Variable | Valor |
| --- | --- |
| `Minori__Okaname__OwnerId` | UUID del perfil de Minori autorizado, disponible como `profile.id` en la exportación de Configuración. |
| `Minori__Okaname__Environment` | `live` para producción. El valor predeterminado del código es `test`. |
| `Minori__Okaname__PublicKey` / `Minori__Okaname__SecretKey` | Llaves de Okaname como variables del servicio de backend. |
| `Minori__Okaname__Institution` | Código opcional de institución. Si se omite, la consulta abarca todas las conexiones propias del ambiente. |
| `Minori__Okaname__HistoryDays` | Ventana de 1 a 730 días. El valor predeterminado es 365 días y el máximo por lectura es 10.000 movimientos. |

La migración `20261223150000_ConfirmOkanameMovements` confirma los movimientos bancarios que habían quedado pendientes y actualiza las revisiones afectadas. El esquema histórico permite conservar los datos de lecturas y vínculos anteriores. Minori ya no consulta ese almacenamiento para importar.
