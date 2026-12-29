# Compatibilidad de Cielo KVM

Esta matriz recoge las funciones implementadas para **Comet Pro GL-RM10, firmware 1.10.x**, y **JetKVM original, aplicación 0.5.12**. Las pruebas de software utilizan dispositivos simulados. Falta validar las combinaciones en equipos físicos, incluidos los cambios de pantalla con Samsung DeX. Otros modelos, entre ellos JetKVM Mini, pueden ofrecer funciones diferentes.

En **Más**, toca el icono de información para consultar las diferencias. **Consola** indica que debes abrir **Más → Consola local** y usar la interfaz del fabricante. El navegador puede pedirte otra identificación. **Sin control** indica que Cielo no ofrece esa función para ese KVM.

## Conectar y controlar

| Función | GLKVM · Comet Pro | JetKVM original |
| --- | --- | --- |
| Auto y Mis KVM | Identificación antes de enviar la clave. Guarda nombre, dirección, red, usuario y perfil remoto. | Misma detección y lista. JetKVM usa una contraseña local o el modo sin contraseña que tenga configurado. |
| Red local o Tailscale | Conexión directa por HTTPS. Admite confirmación de acceso en el Comet. | HTTPS preferente. Si solo sirve HTTP, escribe `http://` y confirma el aviso. La contraseña y la señalización quedan expuestas en ese tramo. |
| Guardar la contraseña | Opcional en Android 11 o posterior con biometría fuerte y certificado HTTPS verificado. | Mismas condiciones. No disponible por HTTP. |
| Teclado, ratón y tacto | Teclado físico o virtual, clic derecho, rueda, arrastre, zoom y panel de ratón relativo. | Mismos controles. El ratón relativo necesita su periférico USB activo. |
| Texto hacia el destino | El KVM traduce el texto a pulsaciones con el mapa de teclado elegido. | Cielo genera las pulsaciones según la distribución elegida. Rechaza caracteres que no puede representar. |
| Texto desde el destino | OCR de la imagen si el Comet dispone del motor de reconocimiento. | Consola para el OCR del cliente oficial. Cielo no sincroniza el portapapeles del destino. |
| Secuencias | Hasta 16 atajos del perfil, con pausas y opción de parar. | Igual. |
| Capturas | Pantalla en PNG o clip WebM sin audio, hasta 30 s y 12 MiB si el cliente codifica VP8. | Igual. |
| Diagnóstico | Señal de vídeo, conexión WebRTC, audio y estado USB. | Versión, señal, WebRTC, periféricos, estado USB y extensión activa. |

**Auto** identifica el KVM de la dirección introducida. Si falla, elige el modelo manualmente. Para Tailscale, establece antes la conexión entre las redes. En **Mis KVM** puedes cambiar el nombre y olvidar una dirección. Si guardaste una contraseña en Android, deja el campo vacío para usar la biometría. En escritorio la contraseña no se guarda.

**El perfil corresponde al equipo que controlas.** Puedes elegir Mac, Windows, Android, Linux, iPad o BIOS y guardar atajos y combinaciones. Haz coincidir el teclado virtual ES, CH o US con la distribución del destino. Un Android o iPad remoto necesita emitir vídeo y actuar como anfitrión USB a la vez. El dispositivo y sus aplicaciones deciden qué teclas y periféricos aceptan.

En un Galaxy, Cielo distingue dedo, ratón y lápiz por evento. Si One UI intercepta el botón del S Pen, mantén la punta quieta para hacer clic derecho. Al cambiar de pantalla se reajusta el zoom. Si Cielo necesita reconstruir la sesión, revisa la cámara y el micro antes de continuar.

Si el puntero remoto queda desplazado incluso cuando está quieto, usa **Alinear el ratón**. Marca dos veces la punta de la flecha en las imágenes que muestra Cielo. Cada combinación de KVM, sistema y resolución conserva su selección. Guarda un perfil con nombre por ordenador, elige otro perfil o usa **Sin corrección**.

## Vídeo y reuniones

| Función | GLKVM · Comet Pro | JetKVM original |
| --- | --- | --- |
| Vídeo del equipo | Activa WebRTC (FEC) en la consola. Ajusta la tasa de bits H.264 y los fps dentro de los límites del firmware. | Calidad alta, media o baja y selección automática, H.264 o H.265 cuando aparezcan. El cliente debe poder decodificar el formato. |
| Audio y micrófono | Escucha la salida HDMI y presenta el micro del cliente como micrófono USB. | Activa audio y micrófono USB. En el destino selecciona la salida de audio del KVM y su micrófono. |
| Cámara del cliente | Desde 1.10.0 con WebRTC (FEC), se presenta como cámara USB. GL-RM1 y GL-RMQ1 carecen de esta función. | Cámara USB con MJPEG comprimido en el cliente. La aplicación del destino pide la resolución y los fotogramas. |
| EDID personalizado | Importa, edita, guarda y recupera el perfil anterior. El Comet puede ampliar a 256 bytes un perfil de 128. | Mismas operaciones, con opción adicional de restaurar el EDID de fábrica. |
| Ocultar el monitor local | Privacidad HDMI si hay salida de paso compatible. | Sin control equivalente. Ocultar la pantalla virtual en reposo afecta a su detección por el destino. |
| Pantalla y reposo | Sin los controles de pantalla de JetKVM. | Brillo y giro de la pantalla de la carcasa, detección del monitor virtual en reposo y ahorro HDMI si es compatible. |
| Reiniciar la transmisión | Reinicio del flujo del Comet. | Sin reinicio equivalente por la API local. Cierra la sesión y vuelve a conectar. |

Elige la cámara en la vista previa y la calidad en **Ajustes → Cámara y calidad**. En móvil la imagen gira con el teléfono. Para comprobar el envío, selecciona la cámara y el micro del KVM en la aplicación de reuniones del destino. Si faltan recursos USB, desactiva un periférico que no uses.

En **Más → Vídeo y pantalla → EDID del monitor** puedes elegir un perfil del KVM, pegar texto hexadecimal o importar un archivo `.bin`, `.edid` o `.txt`. Cielo comprueba la cabecera, la longitud de 128 o 256 bytes y las sumas de comprobación. Guarda una copia local del perfil anterior si es válido. Mantén otra vía de acceso por si el destino deja de emitir una imagen compatible.

## Almacenamiento y alimentación

| Función | GLKVM · Comet Pro | JetKVM original |
| --- | --- | --- |
| Compartir archivos | Sube, descarga o elimina archivos. Monta la unidad virtual completa para leer y escribir desde el equipo. | Sube o elimina imágenes, incluidas las parciales. Para reanudar una subida, selecciona exactamente el mismo archivo. Sin copia de archivos desde la unidad compartida al cliente. |
| Montar una imagen guardada | ISO como CD/DVD. ISO, IMG y RAW como disco USB de solo lectura. | Elige CD/DVD o disco USB al montar la imagen. |
| Imagen desde URL | El Comet guarda el archivo. Espera a que termine y elige cómo montarlo. | Descarga ISO o IMG en segundo plano. Comprueba el progreso o cancela desde USB. |
| Montar la URL sin guardar | Sin control. Descarga primero el archivo en el Comet. | Elige CD/DVD o disco USB. El servidor debe admitir lecturas HTTP por rangos y permanecer accesible. |
| Periféricos USB | Cámara, micro, disco y lector virtual según el firmware. Reinicio de teclado y ratón o de todo el USB. | Audio, micro, cámara, disco y ratón relativo según los recursos disponibles. Reconexión de toda la emulación USB. |
| Encender o despertar | Wake-on-LAN. ATX y pulsador Fingerbot si están conectados. | Wake-on-LAN, reactivación USB y extensión ATX o de alimentación DC si está activa. |

**Expulsa la unidad en el destino antes de desconectarla, modificar periféricos o reiniciar el USB.** Cerrar Cielo puede dejar la unidad montada. La URL debe ser accesible **desde el KVM**. Usa un enlace directo de confianza, preferiblemente HTTPS y sin credenciales. El KVM descarga el contenido. El teléfono no actúa como intermediario. Cielo trabaja con almacenamiento virtual, sin redirigir dispositivos USB físicos del cliente.

## Funciones que quedan fuera de Cielo

Usa la **Consola local** para red y Wi-Fi cuando existan, alta de Tailscale, firmware, certificados, usuarios, registros completos, terminal, consola serie, configuración avanzada de accesorios y otras opciones de administración del fabricante. La presencia de una función en esa consola depende del hardware y del firmware. Los servicios adicionales que requieren un agente instalado en el ordenador, como la sincronización de portapapeles, la transferencia de archivos mediante arrastre o la terminal de JetKVM OS Services, quedan fuera de esta versión. Cielo no incluye acceso por la nube del fabricante, control directo por ADB ni conexión Bluetooth.

## Referencias de los fabricantes

- GL.iNet publica la [guía del Comet Pro](https://docs.gl-inet.com/kvm/en/user_guide/gl-rm10/console_guide/), los [requisitos de cámara](https://docs.gl-inet.com/kvm/en/faq/use_camera_forwarding_for_remote_meetings/) y la [guía de EDID](https://docs.gl-inet.com/kvm/en/faq/how_to_set_edid_for_glkvm/).
- El código de GLKVM documenta los controles de [almacenamiento virtual](https://github.com/gl-inet/glkvm/blob/main/kvmd/apps/kvmd/api/msd.py), [teclado y ratón](https://github.com/gl-inet/glkvm/blob/main/kvmd/apps/kvmd/api/hid.py), [periféricos](https://github.com/gl-inet/glkvm/blob/main/kvmd/apps/kvmd/api/system.py) y [EDID](https://github.com/gl-inet/glkvm/blob/main/kvmd/apps/kvmd/api/upgrade.py).
- JetKVM publica el [historial de firmware](https://jetkvm.com/changelog). En la versión 0.5.12 se consultaron las [operaciones locales](https://github.com/jetkvm/kvm/blob/release/0.5.12/jsonrpc.go), la [cámara](https://github.com/jetkvm/kvm/blob/release/0.5.12/camera.go), el [micrófono](https://github.com/jetkvm/kvm/blob/release/0.5.12/microphone.go), los [medios virtuales](https://github.com/jetkvm/kvm/blob/release/0.5.12/usb_mass_storage.go), las [descargas](https://github.com/jetkvm/kvm/blob/release/0.5.12/internal/imagedownload/imagedownload.go) y el [OCR de la interfaz oficial](https://github.com/jetkvm/kvm/blob/release/0.5.12/ui/src/components/OcrOverlay.tsx).
