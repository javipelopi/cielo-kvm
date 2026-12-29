# Cielo KVM 0.5.0

Cliente experimental para el Comet Pro GL-RM10 y el JetKVM original. La interfaz está en español. Puedes conectarte desde Android, macOS, Windows o Linux.

## Instalar y conectar

En Android 9 o superior, instala el APK de [GitHub Releases](https://github.com/javipelopi/cielo-kvm/releases/latest). La versión 0.5.0 conserva el identificador y la firma de la 0.4.0 y migra las direcciones guardadas. La aplicación se llama **Cielo KVM** y tiene un identificador distinto de Cielo 0.3.1. Ambas pueden convivir. Vuelve a introducir la dirección y comprueba la huella de tu KVM. En ordenadores, consulta la [guía de escritorio](../mac/README.md). macOS puede bloquear los paquetes con firma ad hoc sin notarizar y Windows puede advertir de la falta de firma del proyecto.

<img src="android.png" alt="Pantalla de conexión en Android" width="320">

1. En **Probar los controles** puedes practicar con el teclado, probar la cámara y comprobar el micrófono local. No hace falta conectarse.
2. Conecta la salida HDMI del equipo de destino al KVM y el cable USB de control a un puerto de datos de ese equipo. En un Comet Pro usa el modo **WebRTC (FEC)**. La cámara requiere firmware compatible de la serie 1.10. En JetKVM completa primero la configuración local. La integración está diseñada para 0.5.12.
3. Deja **Auto** y elige arriba el **sistema que controlas**. Cielo identifica Comet o JetKVM en la dirección que escribas antes de enviar la contraseña. Si el firmware no informa del modelo, puedes elegirlo manualmente. En el menú de tres puntos encontrarás Linux, iPad y BIOS. La selección cambia los atajos y las teclas. En Ajustes puedes cambiarla sin cerrar la sesión.
4. Introduce la IP privada o el nombre del KVM. Para Tailscale, establece la conexión antes de abrir Cielo. La pestaña de red separa perfiles. El sistema operativo se encarga de las rutas y el vídeo necesita conectividad directa.
5. En HTTPS, verifica la huella SHA-256 desde un dispositivo de confianza. Si cambia, comprueba el motivo antes de usar **Olvidar**. En JetKVM se permite escribir explícitamente http:// si el dispositivo carece de HTTPS. Solo úsalo si confías en la red. HTTP no protege la contraseña ni la señalización. Cielo no cambia a HTTP por sí sola.

## Mis KVM y acceso biométrico

Cielo añade cada conexión correcta a **Mis KVM**. Para preparar un acceso antes de conectar, escribe la dirección, toca **Mis KVM**, ponle un nombre y pulsa **Guardar dirección**. Toca un equipo para conectar. Usa **•••** a su derecha para cambiar el nombre, elegir el sistema de destino, abrir la dirección en el formulario u olvidar el equipo. Red local y Tailscale tienen accesos separados.

En Android 11 o posterior con biometría fuerte registrada y HTTPS, escribe la clave y marca **Guardar contraseña con biometría**. Comprueba el certificado. Cuando Android lo solicite, autoriza el guardado. En la siguiente conexión deja el campo en blanco y confirma con el sensor del teléfono. Puedes introducir una contraseña a mano si cancelas. Al cambiar las huellas registradas puede ser necesario volver a guardarla. **Ajustes → Borrar contraseña guardada** conserva los perfiles. **Olvidar equipo** elimina también la confianza en el certificado de esa dirección. Las contraseñas guardadas se protegen con Android Keystore. En HTTP y en los clientes de escritorio se introducen en cada conexión.

 **Más → Consola local** abre el navegador en el KVM. Para configurar red, seguridad, firmware o terminal, inicia sesión allí por separado.

## Controlar un teléfono o una tableta

El Android o iPad que quieres manejar debe emitir vídeo y actuar como anfitrión USB simultáneamente. Conecta al adaptador USB-C del dispositivo remoto el HDMI y el USB de datos del KVM. Usa alimentación externa si la necesita. Elige duplicar pantalla o el modo escritorio si está disponible. Selecciona el perfil del sistema remoto en Cielo. En Android, Meta corresponde a la tecla Windows o ⌘. Algunos atajos cambian según el fabricante. El sistema y la aplicación remotos deben admitir la cámara o el micrófono externo para poder seleccionarlos.

## Reuniones

1. Activa **Audio**, **Micro** y **Cámara** según los necesites. Cielo solicita permiso de captura. Si la función requiere cambiar la configuración USB, expulsa las unidades antes de aceptar. El teclado y el ratón pueden desconectarse unos segundos.
2. En la aplicación de reuniones remota selecciona los dispositivos de cámara, micrófono y audio del KVM. En Comet suelen aparecer UVC Camera, Comet Microphone y la salida HDMI. Comprueba el medidor de audio y la vista previa en una llamada de prueba. La captura local por sí sola no demuestra que el equipo remoto esté recibiendo la señal.
3. En móvil, toca el icono en la vista previa para cambiar de cámara. En escritorio, abre el selector desde ese mismo icono. **Ajustes → Cámara y calidad** permite elegir entre las cámaras que expone el sistema. En móvil la imagen se orienta con el teléfono. Para corregir la orientación usa **Girar imagen 90°**.
4. Comet usa WebRTC. Las preferencias de captura son 640 × 480 a 24 fps en Ahorro, 960 × 720 a 30 en Auto y 1920 × 1080 a 30 en Full HD. La red y el firmware pueden reducir el resultado. JetKVM negocia la resolución UVC con el destino y recibe imágenes MJPEG comprimidas en el cliente. El ajuste de calidad modifica la compresión.
5. Al pasar la app Android a segundo plano o minimizar la ventana de escritorio se apagan la cámara y el micro. Revisa su estado al regresar. Comprueba la imagen y el sonido de extremo a extremo antes de depender de ellos.

## Ratón, tacto y teclado

- Un toque hace clic. Mantener pulsado abre el menú contextual. Para arrastrar, toca dos veces y desliza sin levantar el dedo tras el segundo toque. Usa dos dedos para desplazarte o ampliar y tres para mover una imagen ampliada.
- Un ratón físico envía sus botones y su rueda directamente. **Más → Ratón relativo** ofrece un panel para equipos que requieren desplazamientos relativos. El KVM debe admitir ese modo. En Comet selecciónalo en la consola del dispositivo.
- En un Samsung con S Pen, acerca el lápiz y pulsa el botón o toca con el botón presionado. Si One UI abre Air Command antes de que llegue el evento, mantén quieta la punta. No se modifican ajustes globales.
- Al pasar entre DeX y el móvil, la vista se reconstruye y se restablece el zoom. Espera a que terminen los diálogos y las transferencias. Cámara y micrófono permanecen apagados tras reconstruir. Si se recorta la interfaz, usa **Ajustes → Reajustar pantalla**.
- Elige ES, CH o US según el teclado físico configurado en el destino. Los modificadores virtuales se combinan con la tecla siguiente. Desde el lápiz de la barra puedes crear y ordenar tus atajos. F1–F12 y las teclas de navegación están en **Más → Teclas y atajos**. Los atajos de BIOS dependen del fabricante.
- **Más → Escribir texto** simula pulsaciones en el campo que tenga el foco. Comprueba especialmente las tabulaciones y los saltos de línea. Algunas distribuciones no permiten representar todos los caracteres.

## Cuando dos punteros quedan separados

1. Elige el sistema de destino correcto. Si el ordenador conectado ejecuta Windows, selecciona **Windows** aunque uses un Mac como cliente.
2. Abre **Ajustes → Alinear el ratón → Iniciar calibración**. Espera a que se detenga la flecha remota y pulsa en su punta dentro de la imagen. Repite el gesto en la segunda posición. Estas dos pulsaciones se quedan en Cielo.
3. Pon un nombre al ordenador y guarda. Comprueba el centro y las cuatro esquinas. El ajuste corrige escala y posición en ambos ejes para el puntero absoluto. Si no mejora, puedes volver a **Sin corrección**.
4. Se conserva el último perfil activo para cada dirección, modelo, sistema de destino y resolución del vídeo recibido. Puedes crear varios perfiles para la misma combinación y elegirlos en **Alinear el ratón**. Si dos ordenadores emiten la misma señal por el mismo KVM, selecciona su nombre al cambiar de uno al otro. Si usas una dirección de Tailscale y otra de red local, configura cada una por separado.

## Vídeo y automatización

**Más → Vídeo y pantalla → EDID del monitor** permite guardar el EDID actual, importar un binario de 128 o 256 bytes o editar el hexadecimal. Revisa el resumen antes de aplicar. El cambio puede dejarte temporalmente sin vídeo. Mantén otra vía de acceso disponible. Cielo conserva una copia del perfil anterior si lo pudo leer y validar.

**Más → Captura y grabación** guarda imágenes PNG y permite grabar clips WebM de hasta 30 segundos y 12 MiB cuando hay codificador VP8. Solo se incluye la pantalla remota. Cambiar de aplicación durante la grabación descarta el clip. **Más → Secuencias de teclas** permite combinar hasta 16 atajos de un perfil con pausas y detener la ejecución.

## Discos y energía

En GLKVM puedes subir archivos al Comet y conectar el disco virtual al equipo o montar una ISO. Para recuperar archivos, expulsa la unidad en el equipo, desconéctala en Cielo y guarda los archivos en el cliente. En JetKVM puedes subir y montar imágenes de disco o CD/DVD. Si reanudas una subida, elige exactamente el mismo archivo. Las unidades pueden permanecer montadas al cerrar la conexión.

En ambos modelos, **USB → Imagen desde URL** descarga desde el propio KVM. En JetKVM puedes elegir además el montaje directo con un servidor que admita peticiones por rangos. En Comet, espera a que la descarga termine y elige CD/DVD o disco de solo lectura. **Más → Configuración USB** permite cambiar periféricos. Expulsa antes todas las unidades.

Consulta la [comparativa completa de compatibilidad y límites](compatibilidad.md) para distinguir las opciones de cada fabricante.

Wake-on-LAN requiere que lo admita el equipo. Los botones de encendido ATX, el pulsador Fingerbot y la alimentación DC requieren los accesorios correspondientes. Un reinicio o corte de corriente puede hacer que pierdas datos. Las acciones de energía requieren confirmación.

## Si algo falla

Abre **Ajustes → Diagnóstico** para comprobar el canal de control, los dispositivos USB y el vídeo. En Comet comprueba el modo FEC. Si hay imagen sin control, revisa el cable de datos y la configuración USB. Si faltan periféricos en JetKVM revisa **Más → Configuración USB** y los límites de tu firmware. Si no hay señal del equipo de destino, comprueba primero el HDMI.

En los informes públicos indica modelo, firmware, plataforma cliente, sistema remoto y pasos para reproducir el fallo. No incluyas contraseñas, direcciones privadas, cookies, volcados de sesión ni capturas del escritorio con datos personales.
