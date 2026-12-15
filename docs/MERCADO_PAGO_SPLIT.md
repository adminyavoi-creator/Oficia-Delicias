## Corrección Checkout Pro del 6 diciembre 2026

La selección antigua de sandbox_init_point era incorrecta. Se usa siempre init_point. Los usuarios ficticios operan en el host de API habitual con credenciales emitidas para ese test user; el tag canónico test_user distingue cuenta ficticia de real, no el prefijo APP_USR por sí solo. MP_SANDBOX permanece como protección comercial interna y no selecciona una URL antigua de checkout. El historial anterior de este documento es histórico y no debe usarse para volver al redirect sandbox.

- https://github.com/mercadopago/mercadopago-claude-marketplace/blob/main/plugins/mercadopago/skills/mp-integrate/SKILL.md
- https://http2.mlstatic.com/frontend-assets/dx-devsite/devprogram/2023-07-14/checkoutProES.pdf
- https://github.com/mercadopago/cart-magento2/blob/main/src/MercadoPago/Core/Observer/ConfigObserver.php

# Actualización de integración · 5 diciembre 2026

Servidor v12 y PWA publicados. Callback OAuth/PKCE y cotización revisados; webhook productivo firmado probado en el simulador MP con respuesta 204. Tres cuentas dedicadas creadas para vendedor/comprador/marketplace. Sigue pendiente la autorización OAuth del vendedor y una transacción externa de ensayo. No existen cuentas vinculadas ni pagos; los interruptores de cobro siguen apagados.

Fuentes oficiales revisadas:
- https://www.mercadopago.com.mx/developers/es/docs/split-payments/split-1-1/integration-configuration/integrate-marketplace
- https://www.mercadopago.com.mx/developers/es/docs/split-payments/split-1-1/integration-configuration/create-configuration
- https://www.mercadopago.com.mx/developers/es/docs/checkout-pro-preferences/test-accounts
- https://www.mercadopago.com.mx/developers/es/docs/checkout-pro-preferences/integration-test/test-purchases

La prueba de webhook no sustituye una compra. No fijar una tarifa de producción a partir de ejemplos unitarios ni del saldo ficticio. Los avisos de RLS sin políticas en tablas privadas son intencionales: acceso de servicio únicamente. La cotización autenticada usa SECURITY DEFINER para lectura privada y está restringida por identidad/perfil y campos de salida; anon no puede ejecutarla. Advertencias preexistentes de pg_net y protección de contraseñas requieren revisión de seguridad separada.

# Mercado Pago · preparación de Oficia

Fecha: 4 de diciembre de 2026. Base: copia conservada de Oficia 1.4.2, código Android 25. Carpeta de trabajo: `oficia-current`. No se modificó el archivo histórico del AAB.

## Estado real

Estado histórico del 4 de diciembre (consultar actualización siguiente): implementación preparada; no habilitada ni publicada. El propietario indicó que Split 1:1 y la tarifa aún no están configurados. No se crearon cobros, no se vinculó ninguna cuenta real y no se guardaron secretos. Las pruebas SQL se ejecutan en una transacción con `ROLLBACK`; se verificó que no quedó la tabla de pagos ni el espacio de prueba. Esto NO acredita un pago ni un reparto real en Mercado Pago.

## Regla económica

Renta de $100: neto previsto dueño $80; administración total Oficia $20. Si el costo contractual de pasarela con su IVA es F, `marketplace_fee = $20 − F`. El token de la preferencia es el del anfitrión autorizado. No se envía una comisión de $20 adicional al costo de pasarela.

La regla de cada receptor debe ser verificada y vigente, con `rateBps`, `fixedCents`, `taxBps`, `installments: 1`, `paymentTypes` y `validUntil`. Debe representar todos los medios permitidos. Se permiten solo `credit_card`, `debit_card`, `prepaid_card`, `account_money`; no efectivo ni comprobantes manuales. Si las tarifas difieren, restringir los medios o implementar cotización específica ANTES de activar. No se inventa una tarifa de MP.

El 20% incluye los costos e impuestos propios de la comisión de Oficia. Los impuestos, retenciones o CFDI que correspondan a la renta o a la situación fiscal del anfitrión requieren definición fiscal independiente. No se presenta el 80% como utilidad libre de todas sus obligaciones fiscales. El saldo disponible y su liberación los determina Mercado Pago.

## Cuentas y datos

- Dueño: Perfil → Tu cuenta de cobro → Vincular Mercado Pago. OAuth con estado aleatorio de un solo uso, vencimiento de 10 minutos y PKCE S256. Tokens cifrados AES-GCM en esquema privado; renovación con bloqueo. Rechaza la cuenta receptora del marketplace y mezcla de ambientes.
- Cliente: vincula su sesión o selecciona tarjeta directamente en Checkout Pro. No se fuerza OAuth de vendedor al cliente; Oficia nunca recibe su contraseña MP, CVV ni números completos de tarjeta. Perfil muestra historial de sus pagos.
- Operaciones: seguimiento y referencias; no puede convertir un comprobante ni un asiento manual en pago de una reserva electrónica. El histórico mantiene el flujo anterior.

## Confirmación y consistencia

El servidor valida perfil, propietario, tarifa, horario y precio. RPC con bloqueo de espacio crea una intención de 30 minutos y una referencia UUID única. Doble toque/reintento conserva la referencia. El servidor genera la preferencia, con exclusión de medios no permitidos, token del dueño y comisión absorbida.

Webhook valida HMAC, ID, fecha y request ID; consulta el pago a MP con el token del receptor y verifica referencia, importe, moneda, receptor, ambiente, comisión y neto. El parámetro `order` del webhook solo busca la cuenta: no autoriza nada; el resultado canónico debe coincidir con esa orden. No se confía en la URL de retorno ni en lo que diga el navegador.

Solo un pago acreditado, neto correcto y horario vigente autorizan la reserva. Se conserva el worker push existente: dueño y cliente reciben la confirmación después de la autorización, no antes. Realtime actualiza el seguimiento. Pagos tardíos, duplicados y netos distintos se apartan para revisión sin generar otra autorización. El reembolso total/contracargo quita la autorización y excluye ingresos; los reembolsos y compensaciones se gestionan en Mercado Pago, sin transferencias automáticas improvisadas.

Android vuelve mediante `oficia://payment-return`, conserva la sesión y consulta el servidor. La página `/pago/` ofrece regreso a Android o PWA. No interpreta `status=approved` recibido por URL como evidencia de pago.

## Configuración privada pendiente

Guardar exclusivamente en Supabase Edge Function Secrets:

- `MP_CLIENT_ID` y `MP_CLIENT_SECRET`: aplicación específica de Oficia, no credenciales de Delicrunch.
- `MP_MARKETPLACE_USER_ID`: receptor de la comisión Oficia.
- `MP_TOKEN_ENCRYPTION_KEY`: 32 bytes aleatorios en base64/base64url; no rotar sin migrar tokens.
- `MP_WEBHOOK_SECRET`: firma de notificaciones de la aplicación Oficia.
- `MP_SANDBOX=true` para pruebas; no mezclar cuentas.
- `MP_SPLIT_ENABLED=false` hasta terminar la prueba con proveedor.
- `OFICIA_ORIGIN=https://oficia-delicias.vercel.app`.

Los secretos estándar de Supabase se suministran en el servidor; nunca variables `VITE_*` para secretos MP. Los orígenes admitidos son la PWA y WebView local de Capacitor; los endpoints privados verifican JWT con `getUser` y las consultas conservan RLS.

Registrar en MP Developers:

- Callback OAuth exacto: `https://vfvqmlsgqxiarmbquhco.supabase.co/functions/v1/oficia-payments/callback`.
- Notificación por preferencia: `https://vfvqmlsgqxiarmbquhco.supabase.co/functions/v1/oficia-payments/webhook?order=<UUID>`.
- Eventos de pago y secreto de firma. La notificación se registra por preferencia para identificar el receptor sin guardar su token en la URL.

## Secuencia de activación

1. Confirmado el 4 de diciembre en Console: Beta 2 activa 1.4.2 (publicada 25 de noviembre), interna 25/1.4.2 y Alpha 20/1.3.7. Repetir cotejo si se publica otra versión antes de empaquetar.
2. Revisar/aplicar migración y desplegar función manteniendo ambos interruptores apagados. Los cambios de funciones existentes se basan en el esquema inspeccionado el 4 de diciembre; repetir inspección si cambió antes del despliegue.
3. Configurar aplicación MP, callback, PKCE, firma y secretos.
4. Autorizar vendedor de prueba distinto de la cuenta Oficia. El dueño realiza personalmente la autorización.
5. Registrar tarifa verificada del receptor en `private.mp_connections.fee_rule` mediante acceso administrativo. No la puede declarar el dueño desde el cliente.
6. En ambiente de pruebas activar `private.mp_settings.enabled` y `MP_SPLIT_ENABLED`, sin dinero real. Verificar restricciones de medio, cobro aprobado/rechazado/pendiente, webhook firmado, neto 80%, renovación OAuth, expiración, doble toque, dos clientes por mismo horario, reembolso y retorno Android/PWA.
7. Acordar política de cancelación y tratamiento fiscal antes de cobrar a público. Aprobar texto de privacidad/condiciones y actualización de Data Safety de Google Play sobre datos de transacciones.
8. Compilar PWA y Android con las mismas variables públicas, sincronizar Capacitor y verificar `build-info.json`. Publicar primero en prueba interna/cerrada. No subir este código como sustituto de una app funcional si los cobros siguen sin configurar.
9. Solo después habilitar ambiente real con dueños autorizados y tarifa real. No usar dinero real para resolver pruebas técnicas.

## Validaciones

- TypeScript, pruebas de dominio y compilación web.
- Deno comprueba el código de Edge Functions.
- Prueba transaccional `tests/mp-database-rollback.sql` incluye bloqueo por configuración, permisos, neto 80%, referencia idempotente, choque de horarios, bloqueo de inserción heredada y autorización sin pago, confirmación, repetición, resumen del dueño, reembolso y evento fuera de orden.
- La prueba SQL debe ejecutarse únicamente como `BEGIN; <migración>; <prueba>; ROLLBACK;` y con el resultado verificado. No ejecutar la prueba aislada.
- Permanecen pendientes las pruebas reales de integración MP, autorización de vendedor y recepción push/retorno en dispositivo físico.

Referencia adaptada: `TheDevLogos/Delicrunch`, `Backend/SPLIT_MARKETPLACE.md` y `Backend/services/mpSplit.js` (rama main consultada el 4 de diciembre). Delicrunch también declara pendiente su activación; no se trató como un reparto real ya comprobado.

### Resultado de comprobaciones del 4 de diciembre

20 pruebas automatizadas aprobadas; comprobación TypeScript y compilación Vite 8.4.1 aprobadas; Deno comprueba la función. SQL con confirmación, repetición, resumen del dueño, reembolso y eventos fuera de orden aprobado en una transacción revertida. Cinco comprobaciones HTTP locales aprobadas, usando claves ficticias y sin acceso a Mercado Pago. Auditoría de dependencias de ejecución: cero vulnerabilidades reportadas. Se corrigieron avisos compatibles de las herramientas de desarrollo; quedan cuatro avisos transitivos de desarrollo (glob/minimatch, image-size y tar), sin atribuirles una validación integral de seguridad.

Revisión visual local realizada con los componentes reales (sin cuenta conectada ni importes ficticios) en escritorio y 390×844. Documento y viewport de 390 px, sin desbordamiento horizontal; selector de período comprobado. Los servidores temporales de revisión se cerraron.

## Avance de configuración en servicios

Migración aplicada y función `oficia-payments` v1 desplegada el 4 de diciembre. Cobros apagados; modo exclusivamente de pruebas y allowlist vacía. No existen vinculaciones ni pagos en las nuevas tablas. Callback OAuth y PKCE persistidos en la aplicación MP Oficia 3735421658720864; Checkout Pro pasó a Preferences. Webhook de prueba guardado con evento Pagos (legacy) y firma creada en Mercado Pago. La firma y el Client Secret aún NO se guardaron en Supabase.

Bloqueo concreto: la sesión de Supabase en Chrome corresponde a alonsovl.logos88@gmail.com / Alonsovl88074 y muestra organizaciones DeliCrunch, VioletaBot y Yavoi! App; no contiene la organización del proyecto Oficia. CLI lista únicamente Yavoi. El conector Primary sí administra Oficia pero no incluye una herramienta para Edge Secrets. Es necesario abrir el proyecto Oficia en Supabase con la cuenta que lo administra para guardar allí los secretos autorizados, sin guardarlos en código.

Mercado Pago documenta que Client ID y Client Secret aparecen en credenciales de producción después de activarlas; usar ese par OAuth con `MP_SANDBOX=true` y vendedores de prueba no equivale a activar cobros reales. No completar declaraciones legales ni autorizaciones de cuentas ajenas sin la confirmación necesaria.

Comprobación HTTP del despliegue real: callback sin autorización responde 200 con pantalla informativa; webhook sin firma devuelve 401; acción de pago sin sesión devuelve 401. No se enviaron solicitudes de cobro.

### Acceso recuperado y secretos guardados

La sesión correcta de Supabase permitió guardar firma, clave de cifrado de 32 bytes, IDs y banderas de prueba. Confirmados los nombres en la lista de secretos de Edge Functions, sin extraer de nuevo ni imprimir sus valores. `MP_CLIENT_SECRET` sigue pendiente porque Mercado Pago exige verificación SMS para acceder a las credenciales. Se solicitó el código al titular. Los interruptores de producción y cobro continúan apagados; no existen cuentas vinculadas ni pagos de prueba exitosos aún.
