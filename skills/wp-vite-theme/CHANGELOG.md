# Changelog: wp-vite-theme

Formato: [Keep a Changelog](https://keepachangelog.com/es-ES/1.1.0/). Versionado semántico por skill; la versión vive en `metadata.version` de `SKILL.md`.

## [1.5.0] - 2026-12-08

### Agregado
- Sección **Git** en el `CLAUDE.md` del tema (una línea): Claude nunca hace commit, push ni PR. Al terminar un cambio, entrega lista para copiar la rama (`tipo/descripcion-corta`, si se está en `main`) y el mensaje de commit en español, con el estilo de `git log` y sin `Co-Authored-By`. Los temas ya creados pueden pegar esa sección a mano.
- Prueba: el `CLAUDE.md` generado trae la sección.

## [1.4.0] - 2026-11-29

### Agregado
- **Endurecimiento base** en `inc/seguridad.php` (cargado desde `functions.php`), sin cambiar nada de lo que usan la visita, el admin, el editor de bloques ni la API pública de contenido: `/wp-json/wp/v2/users` cerrado sin sesión (en una entrega mostraba el usuario del administrador), `?author=N` sin sesión va a la portada, el oEmbed ya no publica el autor, el sitemap de WordPress sin usuarios, sin la versión de WordPress en los feeds, el editor de archivos del admin desactivado (`DISALLOW_FILE_EDIT`, lo recomienda la guía de seguridad de WordPress) y XML-RPC desactivado (sin métodos, sin pingbacks y sin la cabecera `X-Pingback`).
- **XML-RPC: revisar en cada proyecto.** Jetpack, la app móvil de WordPress y algunos plugins lo usan; se reactiva con `add_filter('<prefijo>_xmlrpc', '__return_true');`. El `CLAUDE.md` del tema lo dice y la skill lo pregunta. El editor de archivos se reactiva con `<prefijo>_editor_de_archivos`.
- `references/seguridad.md`: cada medida, por qué y qué sigue funcionando. `wp-form` no se ve afectado (usa `admin-ajax.php`).
- Pruebas: el scaffold genera `inc/seguridad.php` con el prefijo y `functions.php` lo carga; con `php`, cada medida con WordPress simulado (`tests/seguridad.php`) y `php -l`.

## [1.3.1] - 2026-11-05

### Corregido
- `php -l` usa el mismo PHP que el sitio de Local donde está el tema (lo lee de `sites.json`), no el más nuevo instalado. Antes buscaba solo en `bin/win32/`, y en Windows las versiones nuevas de Local (8.3, 8.4) solo traen `bin/win64/`: terminaba usando 8.2 aunque el sitio usara otra.
- Script nuevo `scripts/local-php.mjs`: busca en `win64` antes que en `win32`; en macOS prefiere la carpeta de la arquitectura de la máquina. Si el tema no está en un sitio de Local o su PHP no está instalado, usa la versión más alta que todavía recibe parches de seguridad, en su parche más nuevo, y explica por qué. Sin Local, usa el `php` del PATH.
- Avisa cuando el PHP del sitio ya no recibe parches de seguridad o le quedan menos de 90 días (según php.net/supported-versions). La skill no cambia la versión del sitio: lo decide el usuario.
- Pruebas nuevas en `tests/check.mjs`.

## [1.3.0] - 2026-10-21

### Agregado
- Carpetas `template-parts/pages/` (secciones de una sola página, una subcarpeta por página: `home/`, `nosotros/`) y `template-parts/components/` (piezas reutilizables en 2 o más páginas). El `CLAUDE.md` del tema trae la regla de decisión y cómo pasar datos con `get_template_part(..., $args)`.

### Cambiado
- Reemplaza la regla `template-parts/sections/` (la carpeta nunca se creaba). `forms/` y `modals/` siguen siendo de `wp-form` y `wp-modal`.

Los temas ya generados no cambian.

## [1.2.0] - 2026-10-20

### Cambiado
- La portada es `front-page.php` en la raíz del tema (antes `page-templates/template-inicio.php` con `Template Name: Página de inicio`). WordPress la usa sola: ya no hay que elegir plantilla y nadie puede romper la home cambiándola en el admin.
- Las demás plantillas de página van en `pages/` (antes `page-templates/`).

### Agregado
- `inc/crear-inicio.php`: al activar el tema crea la página "Inicio" y la fija como portada. Solo actúa si el sitio aún no tiene una portada estática publicada; si ya existe una página `inicio` publicada, la reutiliza.

Los temas ya generados no cambian.

## [1.1.2] - 2026-10-18

### Cambiado
- La skill y el `CLAUDE.md` generado ya no fijan cómo se crean los campos ACF (antes: "desde el admin"). Siguen sin crear archivos ACF; el método lo define el pedido o la skill que lo haga, y si no está definido se pregunta. Los temas ya generados conservan la línea anterior hasta que se actualice su `CLAUDE.md`.

## [1.1.1] - 2026-10-17

### Cambiado
- Si la skill `wp-helper` está disponible, pregunta al inicio si se corre al final y la corre tras el último paso. Es opcional: sin `wp-helper` no cambia nada. Sin cambios en plantillas ni en `scaffold.mjs`.

## [1.1.0] - 2026-10-17

### Agregado
- `page-templates/template-inicio.php` con `Template Name: Página de inicio`: la página de inicio ya viene creada, con `get_header()`, `<main id="main-content">` y `get_footer()` una sola vez.
- Regla en `CLAUDE.md` y en la skill: las plantillas de página van en `page-templates/template-<nombre>.php` y no se crea `front-page.php` (WordPress lo usa antes que la plantilla elegida en el admin).

### Cambiado
- `CLAUDE.md` del tema más corto (de unas 45 a 20 líneas): sin las secciones Estructura y Entradas Vite (se ven con un `ls`), sin la repetición de pnpm y con la seguridad pnpm resumida. Quedan solo las reglas que evitan errores. Cada skill que se use después agrega su propio bloque corto.
- El paso final indica crear la página "Inicio" con esa plantilla y fijarla como página de inicio en Ajustes → Lectura.

## [1.0.1] - 2026-10-17

### Cambiado
- `scaffold.mjs` usa el código común de `scripts/lib/common.mjs` (copia generada desde `shared/common.mjs`). Mismo comportamiento y mismas salidas.

## [1.0.0] - 2026-10-14

### Agregado
- Base del tema WordPress con Vite, Tailwind y pnpm (`scaffold.mjs` y plantillas).
- El slug del tema debe empezar con letra (el prefijo PHP sale del slug).

### Corregido
- Vite usa `server.ws.host` en lugar de la opción `server.hmr.host`, que está en desuso.
- Detener `pnpm dev` en Windows sin dejar un Vite huérfano ni el archivo `hot`.
