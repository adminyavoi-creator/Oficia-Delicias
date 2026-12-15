# Oficia 1.5.1 · video e ingresos

## Apertura

`assets/oficia-splash.mp4` es una copia íntegra del archivo entregado: 1080 × 1920, H.264/AAC, 5.2 segundos. Sustituye la animación SVG de apertura; el fondo de la pantalla de acceso se conserva. Se ajusta con `object-fit: contain`, sin recortar ni ampliar artificialmente su resolución, sobre fondo blanco. La app continúa al evento de fin, sin interrumpirlo con un temporizador. Incluye omitir, silenciar y recuperación ante fallo o bloqueo del navegador. Android Capacitor ya permite reproducción sin gesto; el resultado con sonido depende además del volumen del teléfono. En web, si se bloquea la reproducción con audio, se pide un toque. El video pequeño de apertura se incluye en caché PWA; el video grande del fondo de acceso no.

## Dueños

Perfil → Tu cuenta de cobro conserva la vinculación OAuth de Mercado Pago. Inicio y Tickets muestran total, neto del dueño y comisión; filtros Hoy/Semana/Mes, espacio, estado y ambiente. Gráfica diaria y resumen por espacio. Actualización por cambios de pagos, regreso a la app y consulta periódica de respaldo. No se suman solicitudes pendientes, devoluciones ni repartos inconsistentes. La fecha de ingreso es la acreditación, en America/Chihuahua. Se consultan todas las páginas del período, sin limitar los totales a las primeras 100 filas.

## Administración

Centro de Operaciones → Finanzas muestra pagos electrónicos visibles para Operaciones, rentas acreditadas, neto de dueños, comisión, pasarela y comisión menos pasarela. Esta última no representa utilidad fiscal. Filtros por período, espacio, estado y ambiente; tabla de seguimiento y exportación CSV en el portal web. Historial externo permanece separado en Movimientos. No se ejecutan cobros ni reembolsos desde este panel.

Opiniones incorpora promedio, distribución por estrellas, filtros de espacio/visibilidad/calificación y moderación existente. Las cifras se calculan sobre todas las páginas consultadas; la lista visual muestra las últimas 50 coincidencias. No hay reseñas ni ingresos inventados en la aplicación.

## Estado de Mercado Pago

La base real confirma cero conexiones y cero pagos. `enabled=false`, `sandbox_only=true`. La implementación de dueño existe, pero todavía no se ha validado con un vendedor vinculado ni un pago completo. No se habilitaron cobros con esta entrega. Quedan pruebas de OAuth, tarifa, Checkout Pro, webhook y reparto 80/20.

## Comprobaciones

23 pruebas automatizadas, TypeScript, build web, sincronización Capacitor y bundleRelease. Pruebas nuevas de fecha local, límites de período, separación sandbox, reembolsos, netos inconsistentes y espacios. Inspección visual en escritorio y 390 × 844: sin desbordamiento, filtros y visor de opiniones funcionales. Prueba visual con fixtures exclusivamente en página local ignorada y excluida del build; no se insertaron datos de prueba en Supabase. Apertura real de app comprobada hasta selección de perfil. RLS de pagos y reseñas vigente; una sesión autenticada sin identidad obtiene cero pagos.

AAB 1.5.1/código 27 en `release/`. Actualización: PWA publicada en Vercel READY, despliegue dpl_Bpd43RM5b3jFkj9X4jcwWwcd8AWV, revisión 19cc3021d2b8. Incluye la landing renovada y los datos legales proporcionados por el usuario. El último canal interno publicado sigue siendo 1.5.0/código 26; la entrega 1.5.1/27 se mantiene preparada, sin publicar en Play. La inspección visual de producción fue denegada por el permiso guardado del navegador; la revisión local sí pasó.
