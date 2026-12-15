# Oficia — contexto para continuar el desarrollo

Actualizado: **15 de diciembre de 2026**. Base técnica inspeccionada localmente; las últimas comprobaciones de servicios externos fueron el **6 de diciembre de 2026**, salvo indicación contraria. Este documento no afirma que esas configuraciones sigan iguales hoy.

## 1. Qué es el proyecto

Oficia permite encontrar y ofrecer oficinas, salas de reuniones, coworking, consultorios, espacios para clases y belleza en Delicias, Meoqui y Rosales, Chihuahua. La interfaz es en español, con identidad coral/burdeos, logo de plano de oficina y navegación móvil sencilla. Se mantienen catálogo y recursos de muestra; no presentarlos como inventario comercial confirmado ni sus opiniones como reseñas verificadas.

Hay una sola base **React + TypeScript + Vite**, empaquetada para Android con **Capacitor**. No migrar a Expo/EAS: el objetivo es compartir código, autenticación y backend entre Android y PWA.

## 2. Por dónde comenzar

1. Leer este archivo y después `README.md`.
2. Revisar `PLAN_DE_DESARROLLO.md`: es una bitácora histórica, con estados que se contradicen porque reflejan diferentes entregas. Leer las entradas nuevas primero; no tomar una casilla antigua como estado actual.
3. Para pagos, leer `docs/MERCADO_PAGO_SPLIT.md`, código de la función y migraciones. La integración está desarrollada, pero el pago externo y Split **NO están validados de extremo a extremo**.
4. Ejecutar pruebas y compilación antes de modificar o publicar.
5. Consultar servicios y repositorio actuales antes de afirmar estados de despliegue o de Google Play.

La aplicación vigente está en la **raíz del repositorio**. Las carpetas históricas `espacios-delicias/` y `propuestas-marca/`, si siguen presentes, no son otra aplicación vigente. No copiar su código por encima de la raíz ni borrarlas sin evaluar su utilidad histórica.

## 3. Arquitectura y rutas

| Elemento | Implementación |
| --- | --- |
| Interfaz | React 19, React Native Web 0.21, TypeScript 5.9, Vite 8 |
| Android | Capacitor 8; paquete `mx.oficia.delicias`; recursos y plugin Google propios en `android/` |
| Backend | Supabase: Auth, Postgres/RLS, Storage, Realtime y Edge Functions |
| Hosting | Vercel, proyecto `oficia-delicias` |
| Sesiones | Google web con Supabase OAuth; Android con token nativo entregado a Supabase |
| Mapas | OpenStreetMap y selector de coordenadas del espacio |
| Push | Firebase Cloud Messaging y worker de Supabase |
| Pagos | Mercado Pago Checkout Pro Preferences, OAuth de anfitriones y Split 1:1 |

Rutas públicas:

- `https://oficia-delicias.vercel.app/`: landing institucional.
- `/app/`: aplicación PWA.
- `/admin/`: entrada al portal; los permisos se validan en backend.
- `/informacion/`: ruta histórica que redirige a `/`.
- `/privacidad/`, `/condiciones/`, `/eliminar-cuenta.html`: información pública/legal.
- `/pago/`: retorno de Mercado Pago hacia la app y seguimiento de pago.

`npm run build` compila `dist` y prepara `web-dist` con `scripts/package-web.mjs`. **Vercel publica `web-dist`; Capacitor empaqueta `dist`.** El empaquetador pone la landing en la raíz web sin reemplazar la entrada nativa. No volver a publicar `dist` directamente en Vercel ni fijar un `server.url` remoto en Capacitor.

## 4. Implementaciones presentes en el código

### Acceso y perfiles

- Restauración de sesión, retorno OAuth y personalización por metadatos de Google.
- Elección inicial cliente («Busco espacio») o anfitrión («Rento espacio»); el tipo no debe cambiar libremente al volver a entrar.
- Edición de nombre e imagen y cierre de sesión.
- Operaciones puede alternar al perfil anfitrión mediante permisos explícitos del backend. No autorizar por `user_metadata` ni por una condición visual de correo.
- OAuth de Mercado Pago no exige que coincidan el correo Google, el de Operaciones y el de MP: la vinculación usa UUID del anfitrión y `collector_id` del proveedor.

### Catálogo, disponibilidad y comunicación

- Búsqueda, categorías, filtros de precio/capacidad/servicios, favoritos, fichas e imágenes de espacios.
- Mapa OSM con marcadores/precio e interacción; selector de ubicación del anfitrión con coordenadas.
- Calendario/disponibilidad y reglas de solapamiento en servidor.
- Alta de espacios, varias fotografías y revisión/publicación por Operaciones.
- Reseñas y calificaciones, herramientas de moderación y datos del anfitrión según etapa de reserva.
- Conversación de reserva, flujo de acuerdo y mensajes según autorización/estado. No habilitar contactos/chat antes de cumplir las reglas del servidor.
- Modal y solicitudes de contacto de remodelación desde acceso/landing, gestionables en Operaciones.

### Operaciones y finanzas

- Revisión de espacios, solicitudes, acuerdos, comprobantes y tickets del flujo manual histórico.
- Paneles, métricas y filtros de ingresos de anfitriones y administración; visualización de reseñas.
- Configuración bancaria y registro externo histórico. Un ticket informativo no es CFDI, recibo fiscal ni evidencia de dinero recibido.
- El flujo de Mercado Pago nuevo debe confirmar una reserva solo con un pago canónico aprobado y todas sus validaciones, nunca por parámetros de retorno, UI o aprobación manual de un pago electrónico.

### Push e inicio

- Ajustes por cuenta/dispositivo, bandeja interna, plantillas y worker FCM para estados y mensajes.
- Intro de aproximadamente 5.2 s: espera primer cuadro, sin controles «Silenciar/Omitir», transición a la app y recuperación si el video falla.
- Android permite reproducción automática con audio; web puede exigir inicio silenciado por política del navegador. No prometer audio automático universal.
- Los retornos de Google/MP no deben reproducir otra vez el intro.
- Service worker: clonar respuestas antes de consumirlas y excluir archivos internos como `.vite/manifest.json` del precache.

Estas funciones están implementadas, pero no equivalen a una auditoría completa en dispositivos o a un lanzamiento comercial validado.

## 5. Mercado Pago: estado real y bloqueo principal

Modelo solicitado: anfitrión recibe **80%** del total y Oficia conserva **20%**, absorbiendo dentro de su parte los costos de pasarela/impuestos relacionados. El modelo manual histórico tenía 15%; no mezclar ambos regímenes ni extrapolar estimaciones fiscales antiguas al nuevo. Requiere validación contable y tarifa contractual antes de abrir pagos reales.

Código principal:

- `src/payments.ts`, `src/paymentReturn.ts` y componentes `MercadoPagoAccount`, `ElectronicPayment`, `CustomerPayments`, `OwnerPaymentStats`, `PaymentDashboard`.
- `supabase/functions/oficia-payments/index.ts`.
- `_shared/paymentDomain.ts`, `paymentOAuth.ts`, `paymentPreference.ts`, `paymentWebhook.ts`.
- Migraciones `20261204174951_mercado_pago_checkout_split.sql`, `20261206035919_mp_quote_readiness.sql`, `20261206094205_mp_private_test_catalog.sql`.

Controles implementados:

- OAuth PKCE, estado de un uso, tokens cifrados exclusivamente en servidor y renovación con identidad del mismo vendedor.
- Verificación canónica `/users/me`, país MLM y etiqueta `test_user`; un token APP_USR puede corresponder a una cuenta de prueba. No determinar el entorno solo por el prefijo ni exigir `live_mode` si OAuth lo omite.
- Se rechaza vincular la cuenta integradora como vendedor receptor.
- Cotización autenticada sin reservar; al pagar, precio/disponibilidad e idempotencia se verifican en servidor.
- Checkout usa `init_point`, también con test users. No `sandbox_init_point`. Una preferencia antigua no cambia de credenciales por reescribir su URL.
- Webhook con firma y consulta canónica del pago; valida referencia, receptor, moneda, importe, entorno, comisión y neto. Duplicados/reordenamientos no deben confirmar dos veces.
- Secretos de firma de prueba y producción separados y datos de conexión inaccesibles al cliente.
- Una discrepancia contable o aprobación tardía queda en revisión; nunca corregirla artificialmente a aprobado.

### Último ensayo externo comprobado (6 de diciembre)

Se creó una preferencia nueva de **$100 MXN** con **$20 MXN** de comisión de marketplace. GET de preferencia y vendedor respondió 200; vendedor de prueba activo, receptor y aplicación coincidentes, credencial OAuth renovada. El comprador informó saldo ficticio de $1,000 y probó en sesión separada/incógnito.

**Resultado:** checkout muestra «Algo salió mal. No pudimos procesar tu pago». La búsqueda canónica por referencia responde 200 con **cero pagos**. No existe `payment_id` ni `status_detail` que permita identificar el rechazo. No hay pago externo aprobado ni reparto comprobado.

No atribuir el fallo otra vez a cookies, falta de saldo, diferencia de correos o preferencia antigua sin evidencia nueva. No sustituirlo por una simulación de éxito. `marketplace=NONE` en la respuesta no demuestra por sí solo falta de Split.

Se envió informe autorizado al asistente oficial de soporte MP. Este afirmó crear ticket, pero la consulta posterior no mostró registros y **no hay folio verificable**. Esto sigue pendiente; no afirmar que soporte humano ya aceptó el caso. Los detalles operativos de esa conversación se conservan fuera del repositorio público.

### Configuración externa observada, no revalidada hoy

- Proyecto Supabase: `vfvqmlsgqxiarmbquhco`.
- Función de pagos v14 activa en la última inspección.
- `MP_SANDBOX=true`; Split habilitado solo en ensayo restringido por tabla privada y lista de clientes autorizados. **No equivale a habilitar cobros reales para el público.**
- Fixture privado `oficia-mp-private-100`, visible solo a dueño/verificador autorizado por RLS; no es oferta física.
- Regla de ensayo: `account_money`, costo de pasarela estimado cero y vigencia temporal. No es una tarifa contractual; puede haber vencido. Cotizar y leer configuración actual antes de repetir.
- Una función temporal de auditoría se cerró con respuesta 410 y JWT obligatorio tras consultar; no contiene la implementación activa de pagos ni debe reabrirse públicamente.

## 6. Android, PWA y versiones

- Código Android inspeccionado: **1.5.4, versionCode 30**.
- Última publicación interna documentada: AAB 1.5.4/30. Última producción documentada por separado: 1.5.3/29 enviada a revisión. **No se consultó Play Console hoy; confirmar track/estado reales.**
- Hay cambios posteriores en frontend/pagos respecto al AAB 30. No asumir que el paquete instalado contiene todo lo que ahora está en esta rama.
- Antes del siguiente AAB: confirmar mayor versionCode disponible en Play, incrementarlo, compilar desde la misma revisión que la PWA y probar retorno Google/MP, push y reserva en dispositivo físico.
- No se incluyen AAB, APK, keystores, contraseñas ni archivos locales de firma. Reconstruir paquetes con claves legítimas almacenadas fuera de Git.

## 7. Puesta en marcha

```sh
npm ci
cp .env.example .env.local
# Completar solo variables públicas legítimas de Oficia.
npm run dev
npm test
npm run typecheck
npm run build
```

Consultar los requisitos de Node en las dependencias instaladas (Vite 8 requiere versión compatible; preferir Node 22 compatible). Para Android se usó JDK 21, SDK 36 y Build Tools 35; verificar `android/variables.gradle` y Gradle del proyecto.

```sh
npm run check:android-env
npm run android:sync
npm run android:debug
npm run android:aab
```

`release/GENERAR_AAB.sh` conserva una ruta JAVA_HOME del equipo anterior; adaptarla al entorno de trabajo. Es preferible invocar los scripts npm con JAVA_HOME configurado localmente. La firma usa `android/upload-key.properties` y la llave externa; no publicarlos.

### Variables y secretos

- Cliente: `.env.example`; valores públicos `VITE_SUPABASE_*`, `VITE_GOOGLE_WEB_CLIENT_ID` y `VITE_FIREBASE_*`/`VITE_FCM_ENABLED`. Validación en `scripts/check-android-env.mjs`.
- Servidor: `.env.server.example`, más `MP_WEBHOOK_SECRET_PRODUCTION` y `FIREBASE_SERVICE_ACCOUNT_JSON` en Supabase Edge Secrets. Nunca usar prefijo VITE para secretos MP, clave de servicio o cuenta de servicio Firebase.
- `android/app/google-services.json` es configuración pública de la app Firebase, **no** la clave JSON privada del SDK Admin.
- No imprimir tokens, contraseñas, códigos OAuth, refresh tokens ni secretos en logs, documentación, PR o pruebas.
- Las migraciones versionadas describen cambios; no aplicarlas otra vez a ciegas. Comparar historial remoto y revisar impacto de RLS/triggers primero.

## 8. Pruebas y límites

Validación de esta entrega (15 de diciembre de 2026): **55 pruebas aprobadas**, `npm run typecheck` y `npm run build` correctos. Build produce `dist` y `web-dist`; Vite avisa de un bundle principal superior a 500 kB, mejora de rendimiento pendiente. No se compiló/publicó un AAB ni se revalidaron servicios externos en esta entrega.

`npm test` incluye pruebas de OAuth, preferencias y reanudación de pago, webhook, finanzas, disponibilidad, perfiles, rutas, intro y service worker. TypeScript y build deben pasar también.

`tests/mp-database-rollback.sql` es un ensayo transaccional con ROLLBACK. Contiene supuestos sobre configuración de pagos inicialmente apagada y fixtures; adaptarlo a una base aislada. **No ejecutarlo contra producción sin revisar sus precondiciones.**

Las pruebas unitarias/SQL no prueban autorización externa de MP ni recepción de push con la app cerrada en un teléfono. Mantener evidencia separada de comprobaciones locales, staging y producción.

## 9. Próximos pasos, en orden

1. **Inventario actual:** confirmar rama/commit, deployments Vercel, funciones y migraciones Supabase, secretos configurados sin leer sus valores y versiones/track Play. Conservar servicios de producción.
2. **Bloqueo de MP:** localizar o abrir un único caso técnico verificable con autorización vigente, aportar preferencia/trace del rechazo de forma privada y pedir confirmación de elegibilidad Split y del escenario integrador/seller/buyer de prueba. No cambiar de aplicación o credenciales por conjetura.
3. **Ensayo externo controlado:** tras causa/ajuste concreto, verificar configuración/tarifa vigente, crear solicitud real de prueba desde cliente autorizado y completar con comprador MP ficticio distinto del vendedor/plataforma. Revisar pago canónico, comisión/neta, webhook, retorno, ticket y push. Después probar rechazo, vencimiento, duplicado y reembolso con autorización correspondiente.
4. **Listo para cobros reales:** validar tarifa contractual y tratamiento fiscal; retirar fixture/configuración temporal; verificar OAuth de anfitriones reales; abrir entorno real de forma controlada solo con autorización y sin mezclar cuentas test/reales.
5. **Coherencia de producto:** probar cliente → disponibilidad → pago → anfitrión → operaciones → chat → entrega → reseña, además de alta/fotos/mapa/revisión/publicación de espacio y restricciones de rol.
6. **PWA y Android:** mismo commit, misma configuración pública/backend; construir AAB nuevo y comprobar OAuth certificado Play, FCM, arranque, navegación y retorno desde navegador. Actualizar ficha de Play con funciones realmente operativas.
7. **Portal administrativo:** completar auditoría de módulos y necesidades operativas, alertas, exportaciones, conciliación y métricas sin asumir que los paneles actuales cubren toda la operación. Mantener inventario real/fotos/datos bancarios legítimos fuera de los fixtures.
8. Tras cada tarea: actualizar este contexto y el Plan con cambio, evidencia, resultado y pendiente exacto. No marcar completo un flujo solo porque compila o porque una IA de soporte lo afirma.

## 10. Instrucción breve para otra IA

> Trabaja sobre la raíz de Oficia y lee CONTEXTO_PARA_CONTINUAR.md y el comienzo del Plan. Conserva React/Vite/Capacitor, UI en español y backend compartido. Verifica el estado real de servicios antes de escribir. La integración MP está desarrollada pero su pago ficticio externo sigue bloqueado, sin causa confirmada ni folio humano verificable. No declares pagos aprobados, producción habilitada o paridad PWA/AAB sin pruebas. No publiques secretos ni ejecutes migraciones o movimientos financieros a ciegas. Continúa por los pendientes priorizados y documenta cada resultado.
