# Desarrollo y pruebas de Cielo KVM 0.5.0

## Compilar para Android

El proyecto usa Java, los componentes de Android y un documento de interfaz local. El script genera un paquete instalable directamente, sin Gradle. Requiere Bash, JDK 17 o 21, Android SDK Platform 36, Build Tools 36.0.0, curl, OpenSSL, zip y unzip. En macOS puedes indicar la ubicación del SDK y compilar desde la raíz descomprimida.

```bash
export ANDROID_HOME="$HOME/Library/Android/sdk"
bash build.sh
bash build.sh verify build/Cielo.apk
```

En Linux también se detecta `$HOME/Android/Sdk`. El primer uso descarga desde Maven Central los JAR anotados en `tools/dependencies.lock` y verifica cada SHA-256. Las licencias y avisos están en `THIRD_PARTY`. La salida se encuentra en `build/Cielo.apk`. El proceso verifica la firma v3, la alineación, el nombre de paquete y las versiones de plataforma.

Se genera una clave para compilaciones locales bajo `$XDG_CONFIG_HOME/cielo-kvm`, por defecto `~/.config/cielo-kvm`. Para usar otra identidad de firma define CIELO_KEYSTORE, CIELO_ALIAS y CIELO_STORE_PASS. Se admite CIELO_KEY_PASS cuando las contraseñas son diferentes. Conserva la clave que elijas fuera del repositorio. La clave privada del APK de prueba distribuido no se incluye. Si cambias de firma tendrás que desinstalar la versión anterior, lo que borra perfiles y huellas. Para usar tus propias actualizaciones a largo plazo, firma desde la primera instalación con tu propia clave.

## Escritorio

Entra en la carpeta `mac` y sigue las [instrucciones de desarrollo](mac/README.md). El motor Electron comparte los recursos web con Android. El cliente de escritorio usa el mismo código en macOS, Windows y Linux. Los ejecutables de prueba de macOS llevan firma ad hoc. No se han notarizado. En Windows el proyecto no lleva firma de distribución propia.

## Componentes

- `MainActivity.java` controla el WebView, el origen interno cielo.invalid, los permisos, los selectores de documentos y el traslado entre pantallas. `ControlSurface.java` distingue eventos de ratón, tacto y lápiz. `ExternalKeys.java` traduce posiciones físicas.
- `Link.java` gestiona las conexiones locales con OkHttp, la verificación del certificado, el inicio de sesión de cada fabricante y los canales WebSocket. `GlTools.java` limita los comandos adicionales a acciones concretas del Comet. Para JetKVM sin HTTPS, la aplicación admite HTTP solo tras una elección y confirmación explícitas. En escritorio `mac/net.cjs` implementa el transporte y `mac/preload.cjs` expone el puente de la ventana aislada.
- `app.js` mantiene el estado de la sesión. `tools.js` contiene el catálogo de compatibilidad, la edición de atajos y las herramientas de cada KVM. `library.js` conserva nombres y ajustes de conexión por equipo. `PasswordVault.java` y `AndroidBiometrics.java` protegen el acceso opcional a una contraseña local en HTTPS verificado. La preferencia de conexión no incluye la contraseña. `edid.js` valida los bloques EDID y `remote.js` controla las imágenes remotas. `extras.js` gestiona la calibración por equipo y resolución, los clips y las secuencias de teclas. Las redes son perfiles locales, sin aprovisionamiento de Tailscale.
- `keys.js` y `android-target.js` gestionan las teclas y sus leyendas. `hid.js` implementa los mensajes de control de GLKVM. `media.js` gestiona los canales WebRTC de vídeo y audio del Comet y comparte el tratamiento de orientación de la cámara con el otro cliente.
- `jet.js` configura WebRTC, RPC, mensajes HID, subida de imágenes, audio y cámara MJPEG para JetKVM. Las transferencias no pasan por un servicio propio. Se necesita conectividad directa a los medios.

## Repetir las pruebas

Después de compilar, prepara Node 22 o posterior, npm, un JDK, OpenSSL, Python 3.10 o posterior con aiohttp y Playwright, y Chromium. Ajusta CHROME_BIN si la ruta local es diferente. Las pruebas de red usan certificados temporales y dispositivos simulados en bucle local. El test de Java obtiene un JAR de JSON desde Maven Central y comprueba su huella.

```bash
(cd mac && npm ci --ignore-scripts)
node --test tests/*.test.cjs mac/tests/*.test.cjs
python3 tests/control_surface.py
python3 tests/link_test.py
export CHROME_BIN="$(command -v chromium)"
python3 tests/providers.py
python3 tests/ui.py
python3 tests/library.py
python3 tests/video_tools.py
python3 tests/extra_ui.py
python3 tests/rotation.py
python3 tests/jet_media.py
python3 tests/media.py
```

En un entorno sin interfaz apta para ICE, sustituye el último comando por `SIGNALING_ONLY=1 python3 tests/media.py`. Esa variante comprueba negociación, pistas, mute y recuperación, sin probar el transporte de extremo a extremo. La prueba Jet usa canales de ensayo y comprueba la codificación y decodificación JPEG. Para la prueba opcional de interfaz en Electron consulta [mac/README.md](mac/README.md).

## Publicación desde GitHub Actions

El flujo `.github/workflows/release.yml` se activa en main al actualizar `release/version.txt` o desde Actions con Run workflow. Las pruebas y las compilaciones se hacen con acceso de lectura. El único trabajo que publica obtiene permiso de escritura al terminar las verificaciones. Crea la etiqueta de la versión en el mismo commit y publica los cinco paquetes y sus SHA-256.

Ubuntu compila Android desde las fuentes con JDK 21, Platform 36 revisión 2 y Build Tools 36.0.0. El script `bash tools/android-sdk.sh "$ANDROID_HOME"` descarga las herramientas para Linux en una carpeta absoluta vacía y comprueba sus SHA-256. Dos runners de Ubuntu preparan Windows, Linux y las dos arquitecturas de macOS. Para Mac se usa rcodesign con firma ad hoc y una comprobación de arquitectura y de firma. Los ZIP conservan las licencias de Electron. Actualiza el manifiesto, la versión del cliente de escritorio y `release/notes.md` junto con el número de versión.

### Firma de Android sin clave privada en el runner

El APK compilado por Actions debe ser idéntico al autorizado por el firmante. La carpeta `release/android/<versión>` contiene únicamente el bloque de firma público, su posición y dos sumas de verificación. Se extraen del APK de comprobación con apksigcopier 1.1.1. La clave privada permanece fuera de GitHub. Para preparar una nueva versión con la misma clave y las mismas herramientas en Linux se puede ejecutar lo siguiente antes de subir el commit.

```bash
version="$(cat release/version.txt)"
metadata="release/android/$version"
mkdir -p "$metadata"
CIELO_UNSIGNED=1 ./build.sh
./build.sh
apksigcopier extract build/Cielo.apk "$metadata"
sha256sum build/Cielo-unsigned.apk > "$metadata/unsigned.sha256"
sha256sum build/Cielo.apk | sed "s|build/Cielo.apk|build/Cielo-KVM-$version-Android.apk|" > "$metadata/signed.sha256"
bash tools/verify-release.sh
```

El runner comprueba la suma antes de adjuntar la firma y vuelve a verificar el resultado con apksigner, zipalign, el certificado público esperado, la versión y la suma final. Un cambio en el APK bloquea la publicación. La compilación sin firma se conserva tres días en Actions para comparar las diferencias. No publiques una clave privada, un almacén de claves o sus contraseñas. Los proyectos derivados deben utilizar su propia identidad de firma y ajustar la huella esperada.

## Estado de validación

La versión 0.5.0 se ha compilado y se han verificado la firma y alineación del APK. Las pruebas de Node, el servidor de ensayo, los eventos Android y la interfaz Chromium pasaron en Linux. La prueba de interfaz incluye seis tamaños de ventana, cambios de densidad y orientación, el restablecimiento del zoom, USB, aislamiento entre proveedores y el apagado de capturas. El escritorio se ha iniciado con Electron en Linux. La validación de escritorio incluye la estructura de los paquetes. La biometría se ha probado con un sensor simulado.

En el entorno de compilación solo había una interfaz de bucle local. Se utilizó la variante SDP del test GLKVM. No se ha verificado una llamada de extremo a extremo con KVM físico, DeX real, S Pen en One UI, Tailscale real, ni la apertura en un teléfono Android, Mac o Windows físicos. Prueba el cambio entre pantallas y las cuatro esquinas del puntero, el micrófono en la aplicación de reuniones y una imagen USB de prueba antes de depender del cliente.

## Referencias

- [Comet Pro, guía de consola](https://docs.gl-inet.com/kvm/en/user_guide/gl-rm10/console_guide/)
- [Código de GLKVM](https://github.com/gl-inet/glkvm)
- [JetKVM, versión de referencia](https://github.com/jetkvm/kvm/tree/release/0.5.12)
- [Cambios de firmware de JetKVM](https://jetkvm.com/changelog)
