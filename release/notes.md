Versión experimental para Comet Pro GL-RM10 y JetKVM original. Descarga el APK para Android o el ZIP de tu plataforma. Los equipos con Apple Silicon usan macOS-arm64. Los Mac con procesador Intel usan macOS-x64.

## Novedades

- **Auto** reconoce el KVM antes de enviar la contraseña. **Mis KVM** permite guardar varias conexiones y ponerles nombre.
- Android 11 o posterior con HTTPS verificado y biometría fuerte permite guardar y desbloquear la contraseña. El APK conserva la firma de la versión 0.4.0.
- **Ajustes → Alinear el ratón** corrige la posición y la escala. Marca la punta del cursor remoto en dos puntos y guarda el perfil con el nombre del ordenador. Cada KVM, sistema y resolución conserva su última selección.
- **Más → Vídeo y pantalla → EDID del monitor** importa, edita, comprueba y exporta perfiles HDMI en los dos modelos.
- **USB → Imagen desde URL** admite descarga al KVM en ambos y montaje directo en JetKVM. Se han ampliado los controles de periféricos y las opciones de montaje.
- **Más** incluye secuencias de teclas, capturas PNG y clips WebM sin audio de hasta 30 segundos y 12 MiB en clientes compatibles.

## Antes de instalar

Los paquetes de escritorio para macOS llevan firma ad hoc, sin notarización de Apple. Windows puede mostrar una advertencia de editor desconocido. Las pruebas automatizadas usan dispositivos simulados. Queda pendiente la validación con hardware real. Mantén una vía alternativa de acceso antes de cambiar el EDID, los periféricos o la alimentación.

[Guía en español](https://github.com/javipelopi/cielo-kvm/blob/v0.5.0/docs/guia.md) · [Comparativa y límites](https://github.com/javipelopi/cielo-kvm/blob/v0.5.0/docs/compatibilidad.md) · [Informar de un problema](https://github.com/javipelopi/cielo-kvm/issues/new?template=hardware.yml)
