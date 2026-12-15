# Intro automático de Oficia 1.5.4

Se retira el reproductor interactivo de la apertura. El video permanece oculto hasta recibir un fotograma decodificado; comienza tras disponer de datos. Se conserva el archivo original de 5.2 segundos, sin recortes. Android permite el inicio automático con audio; si un navegador impide audio sin gesto, se reintenta en silencio. No hay botones Silenciar/Omitir ni avisos visibles de los procesos internos.

Al finalizar se desvanece la capa en 200 ms y continúa la app. Error real o falta de avance durante ocho segundos deja continuar sin bloquear el acceso; el tiempo en segundo plano no agota ese plazo. Se limpian eventos, callbacks de video y temporizadores al desmontar. El fondo de acceso se monta después del intro, manteniendo la restauración de cuenta en paralelo.

Validación: seis pruebas nuevas (31 totales) sobre primer cuadro, autoplay bloqueado, codec, finalización única, progreso/segundo plano y limpieza. Chrome escritorio y 390×844 mostraron inicio sin controles, un solo video activo y acceso automático al final. No hubo un dispositivo Android físico conectado para comprobar el síntoma original en ese hardware.

AAB firmado 1.5.4/30 publicado en prueba interna, lanzamiento 24. PWA READY dpl_7i9dTZf1Vrrv1jxCrFZJDA2XD2hP. Revisión de frontend común 1034e21e196a. La versión 1.5.3/29 anteriormente enviada a producción se conservó; esta entrega no modifica aquel paquete.
