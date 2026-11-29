# Client report (optional)

Only when the user asks for it ("informe para el cliente", "respóndele al cliente", "PDF de SEO"). It answers the usual questions of a client after delivery in four blocks, in plain language, without jargon the client would not use.

## Steps

1. Run the audit on production (`audit.mjs https://site --target .`): the report takes the latest audit JSON.
2. Write `specs/seo/informe.md` in Spanish, plain, short sentences, "nosotros" for the team and "ustedes" for the client (or the register the user asks for). Structure:

```markdown
# Informe

Párrafo de introducción: qué responde el documento.

## Títulos y metadatos
Estado actual y criterio usado (qué ofrece + qué busca la persona + marca). Tabla Página | Título actual con los
principales. Cómo se generan solos los de perfiles/servicios nuevos. Descripciones y vista previa al compartir.

## Estrategia y contenidos
La investigación de palabras clave y el inventario (resumen y dónde está la matriz). Qué se recomienda escribir o mejorar.

## Migración
Caso (hosting / plataforma / dominio). Redirecciones 301 (también con parámetros de campañas y redes), variantes del
dominio, Search Console (sitemap, indexación) y qué avisos son esperables. Seguimiento del registro de 404.
Omite el bloque si no hubo migración.

## SEO técnico y datos estructurados
Tabla Aspecto | Estado: sitemap, indexación (qué se excluye a propósito y por qué), rendimiento, metadatos, datos
estructurados (qué dice cada tipo de página), buscadores con IA (GEO: rastreadores permitidos, llms.txt, Bing),
Google Business Profile (recomendación: el botón "Sitio web" apunta a la URL nueva).
```

3. `node <skill>/scripts/report.mjs --marca "<Cliente>" --pdf` → `specs/seo/informe/informe-seo.html` and `.pdf`. Each block ends with the measured state (Correcto / Para mejorar / Por corregir) from the audit. Without `playwright-core` it leaves the HTML and says how to install it (`pnpm add -D playwright-core`); it never installs anything by itself.

Do not promise rankings or dates; describe what was done and what is measured. Do not paste the raw audit: translate each item into what it means for the client.
