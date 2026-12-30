# OrdenaMix

App gratuita para Windows que ordena la música de un DJ: arma carpetas por género, subgénero, año e intensidad, aparta las repetidas y deja las listas listas para tu programa de DJ.

![Un evento armado con sus momentos](docs/evento.png)

![Biblioteca](docs/biblioteca.png)

![La misma biblioteca en el estilo claro](docs/claro.png)

## Qué hace

- **Mide cada canción en tu PC**: BPM, tono (Camelot) e intensidad de 1 (Chill) a 6 (Explosiva).
- **Muestra la onda de cada canción**, sacada de su audio, con graves, medios y agudos en distinto color. Tocá la onda para escuchar desde ahí.
- **Tiene un reproductor de dos platos**: la que suena de cerca, la que sigue abajo y una lista de las que combinan por BPM y tono.
- **Busca el año de estreno, el género y el subgénero** en Deezer, Apple Music y MusicBrainz. Con tu propia clave también usa Last.fm y Spotify.
- **Arma las carpetas como vos quieras**: género, subgénero, año, década, época, intensidad, velocidad, artista o versión, en el orden que elijas. También podés crear carpetas propias con reglas o llenarlas a mano.
- **Separa la música nueva y los clásicos**. Vos decidís cuántos años cuentan como nuevo o clásico.
- **Generaliza los géneros** si querés: solo el principal o con subgéneros, y los que tienen pocas canciones van con uno parecido.
- **Encuentra repetidas** por archivo, por nombre y por cómo suenan, aunque tengan otro nombre o calidad. La mejor copia queda en su género y las que sobran van a `_Repetidas / Artista - Canción` para que las revises.
- **Escribe la intensidad en el comentario** de la canción, para verla y ordenarla dentro del programa de DJ. No toca tus cues.
- **Arma la música de cada evento**: elegís fecha, géneros y momentos (recepción, vals, tandas, cierre), te propone las canciones y las pasa a tu programa como una lista con el nombre del evento. También las copia a un pendrive. La noche entera se ve en una sola onda, con el color de cada intensidad.
- **Limpia tu música**: encuentra canciones dañadas, cortadas o de mala calidad, incluso las que dicen 320 kbps y suenan peor, y las viejas que ya casi no se escuchan. Podés eliminar de a una, las elegidas o todas: siempre pregunta y van a la Papelera.
- **Tiene usuarios**: cada persona entra con su contraseña y ve su propia biblioteca, eventos y ajustes.
- **Avisa cuando hay una versión nueva** y la instala si le decís que sí.
- **Muestra los rankings** de Spotify, Apple Music, YouTube, Shazam, Billboard, Deezer y Last.fm, sueltos o todos juntos por país, con cuáles ya tenés y cuáles te faltan.

| Programa | Cómo recibe las listas |
|---|---|
| Serato DJ | Cajas y subcajas (`.crate`) |
| rekordbox, Engine DJ | Archivo XML para importar |
| VirtualDJ, Traktor | Listas `.m3u` en carpetas |
| Mixxx, djay Pro, otros | Listas `.m3u8` |

La app no toca la base de datos del programa de DJ, con una sola excepción: en Serato puede corregir la ruta de las canciones que ella misma movió, para que tus crates las encuentren. Antes guarda un respaldo y se puede volver atrás o desactivar.

## Instalar

1. Entrá a **Releases**, en esta página, y bajá `OrdenaMix-Instalador` (se instala) o `OrdenaMix-Portable` (se abre directo).
2. La app todavía no tiene firma digital paga, así que Windows puede mostrar «Windows protegió su PC». Comprobá la descarga como se explica abajo y después tocá **Más información > Ejecutar de todas formas**.

### Comprobar que el archivo es el original

En PowerShell, dentro de la carpeta de descargas:

```powershell
Get-FileHash .\OrdenaMix-Instalador-1.8.0.exe
```

El resultado tiene que ser igual al que figura en `SHA256SUMS.txt`. Con [GitHub CLI](https://cli.github.com) también podés confirmar que el archivo salió de este código:

```powershell
gh attestation verify .\OrdenaMix-Instalador-1.8.0.exe --repo RICCHARD455/ordenamix
```

## Cómo cuida tu música

- Antes de hacer nada muestra una vista previa de las carpetas.
- La opción de entrada es **copiar**: los originales no se tocan.
- Después de escribir datos en una canción comprueba que el audio sea idéntico; si no, descarta el cambio.
- Cada cambio queda anotado y se puede deshacer desde **Historial**.
- Nunca pisa un archivo que ya existe, y nunca borra definitivamente: usa la Papelera.
- No deja mandar a la papelera todas las copias de una canción.

Igual que con cualquier programa que mueve archivos, hacé una copia de seguridad antes del primer uso.

## Límites

- El BPM y la intensidad son una estimación. En algunos temas el BPM puede salir a la mitad o al doble; se corrige con ÷2 y ×2.
- El año y el género aparecen primero con los servicios rápidos. Confirmar el año original tarda alrededor de un segundo por canción, porque MusicBrainz pone ese límite; mientras tanto podés usar la app.
- Si venís de una versión anterior, tocá **Completar datos** para que las canciones ya medidas tengan su onda.
- «Combinan» compara BPM y tono estimados: es una sugerencia, probala con el oído.
- Los archivos WMA y los de más de 25 minutos se ordenan, pero no se miden. A los WMA y a los M4A fragmentados tampoco se les escriben datos, para no dañarlos.
- Se deshace desde la organización más nueva hacia la más vieja. Si corregiste el año y la canción tenía la fecha completa, al deshacer vuelve solo el año.
- Es una versión nueva: todavía hay que probarla con más bibliotecas reales. Si algo falla, abrí un *issue*.
- La detección de malas descargas es una ayuda, no una sentencia: escuchá la canción antes de borrarla. No descubre un 192 kbps convertido a 320, y en música apagada puede no notar una mala calidad.
- Los rankings de Spotify y YouTube los publica [kworb.net](https://kworb.net), y el de Billboard, el [archivo de The University of Texas](https://github.com/utdata/rwd-billboard-data). Si esas páginas dejan de actualizarse, la app muestra la fecha del último dato.
- «Viejas que ya no suenan» usa la popularidad de Deezer, que puede no coincidir con lo que funciona en tu pista.
- El usuario es de esa PC. Si te olvidás la contraseña y perdiste el código de recuperación, no hay forma de entrar.
- Los datos de género y año dependen de lo que publica cada servicio.

## Para programadores

Hace falta Node 22 o superior.

```bash
npm ci
npm start      # abre la app
npm test       # pruebas
npm run dist   # arma los .exe (en Windows)
```

| Carpeta | Contenido |
|---|---|
| `src/core` | Nombres, géneros, etiquetas, repetidas, organizador, eventos, servicios y listas |
| `src/analysis` | BPM, tono, intensidad y huella de audio |
| `src/ui` | Pantallas |
| `src/main.js` | Proceso principal y permisos |

Para publicar una versión: cambiá `version` en `package.json`, subí el cambio y creá la etiqueta (`git tag v1.0.1` y `git push --tags`). GitHub arma los ejecutables y los publica.

Las mejoras son bienvenidas: abrí un *issue* o un *pull request*. Los géneros y artistas están en `src/core/genres.js`.

## Licencia

[MIT](LICENSE). Usa [Electron](https://www.electronjs.org) (MIT), [node-taglib-sharp](https://github.com/benrr101/node-taglib-sharp) (LGPL 2.1) y la tipografías Saira y Bricolage Grotesque (OFL).

Los nombres de programas y servicios pertenecen a sus dueños. OrdenaMix no está afiliada a ninguno.

---

**English:** OrdenaMix is a free, open-source Windows app (Spanish UI) that sorts a DJ's music into folders by genre, year and energy, finds duplicates by sound, and exports crates or playlists for Serato, rekordbox, VirtualDJ, Traktor, Engine DJ and Mixxx.
