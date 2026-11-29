# Base hardening (`inc/seguridad.php`)

Goal: close what exposes data or invites attacks **without changing anything a visitor, an editor or a client integration uses**. Every measure was checked against WordPress core (7.1) and has a filter or constant to undo it.

| # | Measure | Why | What still works | Undo |
|---|---|---|---|---|
| 1 | `rest_endpoints`: remove `/wp/v2/users` and `/wp/v2/users/(?P<id>)` when `! is_user_logged_in()` | Anyone could list the users' slugs (half of a login attempt). Found on a delivered site. | Block editor and admin (they call it with a session and nonce); `/wp/v2/posts`, `pages`, custom post types and taxonomies; `wp-form` (uses `admin-ajax.php`); Yoast. `/wp/v2/users/me` still requires a session. | remove the filter in a project file |
| 2 | `?author=N` without a session → 301 to the home (priority 1 on `template_redirect`, before core's canonical redirect) | Core redirects `/?author=1` to `/author/<user>/`, revealing the user. | Author archives by their normal URL (Yoast's "disable author archives" handles those). Logged-in users. | remove the action |
| 3 | `oembed_response_data`: author name and URL become the site's | Embedding a post elsewhere published the author's display name and archive URL. | Embeds keep working; core uses the same values when there is no author. | — |
| 4 | `wp_sitemaps_add_provider`: no `users` provider | The core sitemap listed author URLs. | Posts, pages, types and taxonomies stay in the sitemap. With Yoast its own sitemap replaces core's. | — |
| 5 | `the_generator` → empty | The WordPress version in RSS feeds (cleanup.php removes it from `<head>`). | Feeds. | — |
| 6 | XML-RPC: `xmlrpc_enabled` false, `xmlrpc_methods` empty, no `X-Pingback` header | Old protocol, today mostly used for password guessing in batches (`system.multicall`) and pingback spam. `xmlrpc_enabled` alone only turns off authenticated methods; emptying the methods also stops pingbacks. | Everything except clients that use XML-RPC. **Jetpack and the WordPress mobile app use it**: ask in each project. | `add_filter('<prefix>_xmlrpc', '__return_true');` |
| 7 | `DISALLOW_FILE_EDIT` (defined at `after_setup_theme` if not already defined) | The admin's theme/plugin file editor runs PHP from the browser; recommended by WordPress' hardening guide. | The admin, updates and installs (that is `DISALLOW_FILE_MODS`, not touched). | `add_filter('<prefix>_editor_de_archivos', '__return_true');` or define it in `wp-config.php` |

Not done in the theme (they belong to the server or `wp-config.php`): blocking `xmlrpc.php` and `readme.html` at the web server, `DISALLOW_FILE_MODS`, security keys, login rate limiting, HTTPS. `wp-seo`'s audit reports `readme.html` and a responding `xmlrpc.php` as warnings.

Sources: https://developer.wordpress.org/advanced-administration/security/hardening/ , https://developer.wordpress.org/reference/hooks/rest_endpoints/ , …/xmlrpc_enabled/ , …/oembed_response_data/ , …/wp_sitemaps_add_provider/ .
