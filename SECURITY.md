# Seguridad

## Avisar de un problema

Usá **Security > Report a vulnerability** en esta página de GitHub. Así el aviso queda privado hasta que haya una corrección.

## Qué hace la app para protegerte

- La ventana corre aislada (sandbox) y no tiene acceso a internet, a Node ni a las rutas de tus archivos.
- Solo se conecta por HTTPS a una lista fija de sitios, que está en `src/core/online.js`. Envía el artista y el título; nunca archivos.
- No tiene cuentas, publicidad, estadísticas de uso ni actualizaciones automáticas silenciosas.
- No pide permisos de administrador.
- Las claves opcionales de Last.fm y Spotify se guardan cifradas por Windows.
- El ejecutable comprueba que su código interno no haya sido modificado y tiene desactivadas las opciones que permitirían inyectarle código.
- Los ejecutables se arman en GitHub a partir de este código, con SHA-256 y certificado de origen.

Bajá la app solamente desde la sección Releases de este repositorio.
