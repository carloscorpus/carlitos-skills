## SEO (wp-seo {{ENGINE_VERSION}})
- `inc/seo/{motor,schema,pieza,descripcion,admin}.php` son el motor: no los edites (se actualizan desde la skill). `inc/seo/config.php` lo genera `wp-seo` (`generate.mjs`) desde la línea **SEO** de cada spec, la sección **SEO** de `specs/_shared.md`, `acf-json/` y las filas aprobadas de `specs/seo/palabras-clave.md`: cambia eso y vuelve a generar.
- El schema se suma al de Yoast (o Rank Math), nunca lo reemplaza: tipo de negocio y datos de las opciones del sitio, tipo de cada página y su entidad (`Person` para personas: `Physician` es un consultorio). FAQPage solo con preguntas y respuestas visibles en esa página.
- Los ajustes de Yoast y las frases clave se aplican en Herramientas › SEO del tema: muestra el cambio antes y no pisa lo editado a mano.
- Cada plantilla tiene un solo `h1` que nombra el tema de la página; si el diseño pone una frase, un texto ya visible pasa a ser el `h1` sin cambiar el diseño. Las fotos de personas llevan `alt` "Foto de {nombre}".
- Antes de entregar o cerrar una fase: `audit.mjs <url>` (local y producción).
