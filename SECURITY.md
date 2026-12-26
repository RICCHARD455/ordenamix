# Seguridad

## Avisar de un problema

Usá **Security > Report a vulnerability** en esta página de GitHub. Así el aviso queda privado hasta que haya una corrección.

## Qué hace la app para protegerte

- La ventana corre aislada (sandbox) y no tiene acceso a internet, a Node ni a las rutas de tus archivos.
- Solo se conecta por HTTPS a una lista fija de sitios, que está en `src/core/online.js` y `src/core/updater.js`. A los servicios de música les envía el artista y el título; nunca archivos.
- No tiene publicidad ni estadísticas de uso.
- El usuario y la contraseña existen solo en tu PC. De la contraseña se guarda una huella (scrypt) que no se puede revertir, y los intentos repetidos se frenan.
- La sesión evita que otra persona abra la app con tu biblioteca y tus eventos. No cifra los archivos: quien tenga acceso a tu usuario de Windows puede leer los datos de la app y tu música.
- Cuando hay una versión nueva avisa y pregunta. Baja el instalador solo de este repositorio y comprueba su SHA-256 antes de abrirlo.
- No pide permisos de administrador.
- Las claves opcionales de Last.fm y Spotify se guardan cifradas por Windows.
- El ejecutable comprueba que su código interno no haya sido modificado y tiene desactivadas las opciones que permitirían inyectarle código.
- Los ejecutables se arman en GitHub a partir de este código, con SHA-256 y certificado de origen.

Bajá la app solamente desde la sección Releases de este repositorio.
