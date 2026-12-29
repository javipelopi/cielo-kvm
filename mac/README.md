# Cielo KVM para escritorio

Esta carpeta contiene el cliente Electron para macOS, Windows y Linux. Usa las mismas pantallas y sesiones WebRTC que Android. Los perfiles Mac, Windows, Android, Linux, iPad y BIOS cambian los atajos para el equipo que controlas.

## Abrir la aplicación

Descomprime el paquete completo. En Windows y Linux conserva la carpeta junto con todos sus archivos.

| Paquete | Ejecutable |
| --- | --- |
| Cielo-KVM-0.5.0-macOS-arm64.zip | Cielo KVM.app en Mac con Apple Silicon |
| Cielo-KVM-0.5.0-macOS-x64.zip | Cielo KVM.app en Mac Intel |
| Cielo-KVM-0.5.0-Windows-x64.zip | Cielo KVM.exe |
| Cielo-KVM-0.5.0-Linux-x64.zip | cielo-kvm |

Los paquetes de prueba para Mac llevan firma ad hoc sin notarización de Apple. El paquete de Windows carece de firma propia del proyecto. Las políticas del sistema pueden impedir la apertura. Si ocurre, puedes ejecutar el código fuente con Electron en un entorno de desarrollo adecuado. Los paquetes de Linux requieren las bibliotecas del entorno gráfico de Electron y compatibilidad con su aislamiento de procesos.

## Uso

1. Prueba el clic derecho, el teclado y los atajos en **Probar los controles**.
2. Elige el sistema de destino y la red. Introduce el nombre o la IP privada, con el puerto si lo necesitas. La detección automática consulta solo esa dirección. Si el firmware no permite distinguir el modelo, elige GLKVM o JetKVM manualmente.
3. En HTTPS, comprueba la huella SHA-256 del certificado por un medio de confianza antes de aceptarla. El cliente bloquea los cambios de certificado. Si has renovado el certificado a propósito, usa **Olvidar** y vuelve a verificarlo.
4. Para JetKVM sin HTTPS, solo si confías en la red, escribe la dirección completa con **http://** y confirma el aviso. La contraseña, la sesión y las órdenes viajan sin cifrado HTTP. Las direcciones con una huella HTTPS guardada requieren HTTPS.
5. Activa la cámara y el micrófono desde la sesión cuando estén disponibles en tu KVM. Al minimizar la ventana se interrumpe la captura. Para ver los permisos del sistema en Mac, abre **Ajustes del Sistema → Privacidad y seguridad**.

El ratón mueve el puntero remoto sobre la imagen con independencia del tamaño de la ventana. El botón secundario, la rueda y el arrastre se envían al equipo. Con el panel táctil puedes ampliar alrededor del puntero mediante un pellizco. El arrastre con el botón central desplaza una imagen ampliada. El botón de encuadre recupera el tamaño inicial. Esc sale de la vista a pantalla completa. Cuando el sistema local reserva una combinación, usa la barra de atajos.

La consola web se abre en el navegador del sistema, solo en la dirección del KVM conectado. El navegador debe iniciar su propia sesión. El USB virtual usa el selector de archivos local. Si eliges una imagen desde URL, el propio KVM descarga el archivo. Comprueba que la dirección merece tu confianza y que el KVM puede alcanzarla. Si vas a guardar un archivo desde GLKVM, elige un nombre que aún no exista.

Las capturas PNG, las grabaciones WebM y los perfiles EDID se guardan mediante el diálogo del sistema. Cada exportación admite hasta 12 MiB.

## Desarrollo y pruebas

Se necesita Node.js 22 o posterior con npm. Las pruebas de red utilizan OpenSSL para crear certificados efímeros. Desde esta carpeta ejecuta lo siguiente.

```sh
npm ci --ignore-scripts
npm test
npm exec --yes --package=electron@45.8.2 -- electron .
```

La prueba opcional de interfaz usa el motor Electron con un perfil temporal. En Linux solicita audio y vídeo simulados. Si ya tienes el ejecutable oficial puedes invocarlo directamente sobre `tests/desktop.cjs`.

```sh
npm exec --yes --package=electron@45.8.2 -- electron tests/desktop.cjs
```

## Versiones para distribución

Los paquetes se generan en GitHub Actions. El script de cada runner instala las dependencias fijadas por el archivo de bloqueo, ejecuta las pruebas y usa la versión de `package.json` para nombrar los ZIP. La tarea macOS ejecuta `bash mac/release.sh macOS-arm64 macOS-x64`. La tarea Ubuntu ejecuta `bash mac/release.sh Linux-x64 Windows-x64`. Los dos comandos parten de la raíz del repositorio.

Para construir paquetes en macOS o Linux hacen falta Python 3.10 o posterior, zip y unzip. Desde macOS el script usa codesign para la firma ad hoc. También comprueba la arquitectura de cada binario y verifica la firma de los componentes anidados. Las versiones y huellas de los archivos oficiales de Electron están fijadas en `package.py`. Tras la primera descarga puedes conservar los ZIP verificados con `--cache`.

```sh
python3 package.py macOS-arm64 macOS-x64 Windows-x64 Linux-x64
```

Para preparar los paquetes de macOS desde Linux instala apple-codesign y facilita la ruta de rcodesign. La comprobación de metadatos en Linux es una comprobación preliminar. Antes de distribuir, verifica la firma con las herramientas de Apple y prueba el arranque en un Mac.

```sh
python3 package.py --rcodesign "$(command -v rcodesign)" macOS-arm64 macOS-x64
python3 package.py Windows-x64 Linux-x64
```

Desde la carpeta mac, los resultados se guardan en `dist/`. El script empaqueta exclusivamente los archivos necesarios para el cliente, los recursos compartidos de `../app/src/main/assets`, los avisos de licencias, el módulo ws y el motor de Electron.

## Arquitectura

- `main.cjs` sirve los recursos locales bajo el origen interno cielo.invalid, valida los mensajes de la ventana principal y maneja los diálogos nativos.
- `preload.cjs` expone una interfaz limitada dentro de un contexto aislado.
- `desktop.js` traduce los eventos del ratón y el trackpad a coordenadas HID. El teclado y las combinaciones se gestionan con el código compartido.
- `net.cjs` limita el transporte HTTP y WebSocket a direcciones IPv4 privadas, el rango de Tailscale y direcciones IPv6 locales únicas. Fija la dirección elegida durante la sesión y comprueba la huella del servidor antes de enviar credenciales. Las cookies de sesión se mantienen en memoria. Las huellas y preferencias se guardan en el perfil local.
- Los medios y los canales de datos se gestionan en la interfaz compartida. Las funciones dependen del firmware y del hardware del KVM.

