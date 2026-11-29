# SEO

An accordion does not improve SEO. The rules here make sure it does not hurt, and say when an accordion is the wrong tool.

## What helps

- **Print the content in the page HTML.** The panels are rendered by PHP inside the page, so the text is in the source, in the DOM from the first paint and available to assistive tech. Google indexes content in collapsed `<details>` as part of the page.
- **Short, real titles.** The `<summary>` text is the question or label; write it the way a person would search it.
- **Use real headings when the titles are headings** (`heading` option), in order and never `h1`. Otherwise leave them as plain labels.
- **Keep Core Web Vitals clean.** The panel has no fixed height and the engine animates with CSS only, so nothing shifts the layout beyond the item itself. In your view: `width` and `height` on images, `loading="lazy"` on heavy images and iframes (they would otherwise download while the item is closed), no render-blocking embeds.
- **Link to an item with `<a href="#id">`.** The engine opens it and scrolls to it; the link also works as a normal anchor without JavaScript.

## What hurts

- **Content that matters for ranking hidden in a closed item.** Text that needs a click may be given less weight. If it is the point of the page (the description of a service, the main text of a product), show it; use the accordion for secondary detail (questions, specs, conditions).
- **Hiding with `display: none` / `hidden`.** Use the closed `<details>`, which the browser can still search and open.
- **Loading panel content with `fetch`.** It is not in the initial HTML.
- **A whole page made of accordions.** Usability suffers and so does skimming. Past ~10 items, group them under headings.
- **Duplicated content.** The same text in an accordion and visible elsewhere on the page.

## FAQ structured data (`FAQPage`)

- **When:** the accordion shows **real questions with their answers**, visible on that page (open or closed: a closed `<details>` is still in the HTML). The page does not need to be only a FAQ page: a service page with its own questions qualifies.
- **When not:** content that is only collapsed (specs, conditions, "ver más", a menu), and the same block of questions repeated on many pages (one page per block).
- **Who prints it:** `wp-seo`, never the accordion engine or the view. Yoast prints the schema in `<head>`, before the accordion renders, so `wp-seo` reads the same ACF repeater the view prints (the spec's SEO line, `Preguntas:` with the repeater and its question and answer subfields) and adds `FAQPage` to Yoast's `WebPage` with those questions. One source, so the JSON-LD never drifts from the visible text.
- **Why it is still worth it:** Google stopped showing FAQ rich results for every site on 7 May 2026 (from 2023 only government and health sites had them). The markup is still valid schema.org and costs nothing extra: it tells other search engines and AI assistants which questions the page answers.
- **Check:** `node tests/check.mjs <url>` reports `faq-hidden` when a question of the page's `FAQPage` is not the title of any item.

## Not covered by this skill

Structured data, meta tags and canonical URLs belong to the page, not to the accordion.
