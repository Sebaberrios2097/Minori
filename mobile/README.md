# Minori Android — incremento de desarrollo

Cliente React Native + Expo (SDK 58, React Native 0.88.2), independiente del frontend web. El ID `cl.byteseb.minori.dev` es exclusivo del cliente de desarrollo local; el ID confirmado para APK de pruebas y distribución es `cl.byteseb.minori`. La primera release firmada `0.1.0` se publicó en GitHub.

## Arranque en Windows

Requisitos: Node 24, JDK 17 y un SDK Android escribible con plataforma 37, Build Tools 37.0.0, NDK 27.1.12297006 y CMake 3.22.1. La configuración Gradle actual utiliza API mínima 24 y API objetivo 36. Configurar el emulador o un dispositivo Android; no se depende de Expo Go.

Si el SDK original está instalado en `Program Files` y Gradle no puede instalar sus componentes, usar un SDK en la carpeta del usuario. Para las instalaciones en `%LOCALAPPDATA%\Android\Sdk`, configurar las variables de esta sesión de PowerShell:

```powershell
$env:ANDROID_HOME = Join-Path $env:LOCALAPPDATA 'Android\Sdk'
$env:ANDROID_SDK_ROOT = $env:ANDROID_HOME
```

```powershell
cd mobile
npm ci
npx expo install --check
npx expo-doctor
Copy-Item .env.example .env.local
# Editar .env.local: EXPO_PUBLIC_MINORI_API_ORIGIN=https://minori.byteseb.cl
npm run typecheck
npm test
npm run bundle:android
npm run android
```

El origen debe ser HTTPS, sin credenciales, query, ruta, ni sufijo `/api/v1`. Usa solo un servidor de pruebas con certificados válidos y cuentas ficticias. No se habilita HTTP para la API ni se desactiva la validación de TLS. La URL se configura en desarrollo/compilación, no mediante una pantalla pública de la app. El puerto HTTP Docker local está limitado a loopback y no es accesible por un teléfono; no abrirlo a Internet. `package-lock.json` fija las dependencias compatibles, incluida la versión de React DOM requerida por las dependencias de Expo Router. En ejecuciones posteriores, `npm run start` inicia Metro para el cliente de desarrollo instalado.

Para compilar el APK de desarrollo sin conectar un dispositivo, desde `mobile/`:

```powershell
npm run prebuild:android
Push-Location android
.\gradlew.bat :app:assembleDebug --console=plain
Pop-Location
```

El resultado esperado es `android/app/build/outputs/apk/debug/app-debug.apk`. El proyecto Android se genera desde la configuración Expo y se mantiene fuera del historial Git. Este APK de desarrollo requiere Metro y una configuración HTTPS de prueba para utilizar Minori.

Para las pruebas de usuario se prevén APK autónomos `0.x` con código de versión ascendente, firma compatible y GitHub Releases. La landing enlazará al archivo `Minori.apk` del canal autorizado. El primer APK definitivo será `1.0`; el APK debug descrito arriba no se destina a ese canal.

## APK autónomo y GitHub Releases

El workflow [Minori Android](../.github/workflows/android-release.yml) genera la distribución mediante `workflow_dispatch`. En GitHub, configurar el entorno `android-release` con los secretos `ANDROID_KEYSTORE_BASE64`, `ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_ALIAS` y `ANDROID_KEY_PASSWORD`. El origen HTTPS predeterminado es `https://minori.byteseb.cl` (Railway); la variable de entorno de GitHub `MINORI_API_ORIGIN` puede sobrescribirlo para una API de pruebas.

Ejecutar el workflow con versión `0.1.0`, código `1` y `publish=false` para obtener y revisar el artefacto firmado. Una vez aprobado, ejecutar con `publish=true` para crear la release `android-v0.1.0` con `Minori.apk` y `update.json`. Las siguientes ejecuciones deben aumentar el código y mantener el mismo certificado. Usar `1.0` solo al terminar las pruebas. El workflow verifica firma, alineación, identidad y versión antes de publicar, y rechaza publicaciones con versiones repetidas o códigos no ascendentes.

La clave de firma debe conservarse fuera del repositorio, incluyendo copia de recuperación protegida. No incluir el archivo ni sus contraseñas en Git o en el APK. La landing habilita el enlace cuando existen ambos assets. El cliente consulta GitHub al iniciar y permite buscar manualmente en Configuración; el módulo Android descarga el APK y verifica hash, tamaño, ID, versión y firma antes de abrir la instalación del sistema. Se requiere confirmación del usuario y, en Android 8 o superior, habilitar la instalación desde Minori si todavía no está permitida.

## Alcance del primer incremento

- Interfaz nativa, isotipo vectorial de Minori, barra inferior de cinco accesos, navegación interna, botón Atrás, áreas seguras y tema del sistema. La identidad visual replica los tokens de web; se aproxima la decoración personalizada de las tarjetas sin reproducir todavía todos los patrones.
- Login con el contrato vigente y prototipo del transporte de sesión basado en cookies nativas. Verifica `/auth/session` y la identidad esperada antes de leer `/finance`. No guarda contraseñas ni tokens en JavaScript, ni persiste el agregado financiero. El prototipo solicita un login explícito en cada arranque en frío; no afirma que el almacén de cookies nativo esté protegido mediante Keystore. La tarea de verificar la compatibilidad real de cookies (HttpOnly, Secure, SameSite, expiración y revocación) en Android sigue pendiente.
- Resumen, cuentas por tipo y detalle (incluidos cierres confirmados), movimientos por mes/tipo y detalle, proyección de vencimientos CLP, compromisos agrupados usando el dominio de web. Los módulos son inicialmente de consulta. No hay operaciones financieras de escritura expuestas en UI; el adaptador HTTP ya define la forma del comando con revisión y no hace reintentos automáticos.
- Actualización manual y al volver al primer plano, manejo de errores HTTP y cierre de sesión. Si falla la revocación, no se muestran datos y se puede reintentar el cierre. No existe modo offline ni se sincronizan datos hacia una base local.

## Segundo incremento: alta de movimientos

Desde Movimientos se pueden registrar gastos, ingresos y transferencias en CLP, incluidos pagos de tarjetas y líneas de crédito, con nombre, fecha, nota, subcategoría opcional y productos compatibles. El formulario distingue movimientos históricos con fecha de referencia y admite conservar un borrador en memoria al salir. El comando existente `create-movement` recibe una revisión y uno o dos registros con identificadores generados una sola vez; la API aplica los saldos y cupos y devuelve el agregado actualizado. Ante conflicto o respuesta incierta se consulta al servidor y se comprueban esos identificadores antes de permitir otro intento manual. Se debe probar el flujo completo en Android; edición, cuotas y vínculos a compromisos quedan para incrementos posteriores.

Se reutilizan directamente módulos TS puros de `frontend/src/domain`, y los tipos de `frontend/src/data/account-api.ts` (solo importación de tipos). Metro observa la carpeta de dominio; no importa UI web. La API de ASP.NET Core y PostgreSQL siguen intactas. La extracción a `packages/` se hará cuando exista una compilación y pruebas nativas verificadas.

## Pendiente antes de un APK utilizable

- La compilación Gradle y firma de la primera release se completaron en CI. Confirmar instalación, interfaz y flujos en emulador/Android real.
- Validar cookies, aislamiento, revocación, reanudación y conectividad contra API de pruebas. Si el transporte no es adecuado, definir un contrato nativo revocable separado sin debilitar la seguridad web.
- Portar formularios y mutaciones restantes: registro, cuentas, edición de movimientos y sus cuotas/abonos, categorías, compromisos, facturación y conciliación. Completar calendario, simulaciones, personalización, accesibilidad y ajustes.
- Probar la primera release firmada y actualización real de una versión a otra sobre un dispositivo. Implementar enlaces de invitación de acuerdo a [mobile-plan.md](../docs/mobile-plan.md).

`npm test` funciona con Node 24 sin instalar Expo; usa datos sintéticos y respuestas HTTP simuladas para verificar el contrato y la reutilización de cálculos. No representa una prueba de conexión ni validación de Android.
