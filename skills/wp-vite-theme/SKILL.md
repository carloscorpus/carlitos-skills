---
name: wp-vite-theme
description: 'Scaffold a new WordPress theme (Local WP) with Vite + JS + Tailwind (latest) + pnpm. Use when the user starts a new WP theme project, says "inicia tema", "nuevo tema wp", "scaffold theme", "arranca proyecto wp con vite", or asks for the usual enqueue.php / vite.config.ts / style.css / header / footer base.'
metadata:
  version: "1.4.0"
---

# wp-vite-theme

Generate the standard theme base. Only names change per project. Templates live in `templates/` (`*.tpl`), placeholders use `{{...}}`. `scripts/scaffold.mjs` (next to this file) copies and fills them; never copy or replace templates by hand.

## Placeholders

| Placeholder | Example | Used for |
|---|---|---|
| `{{THEME_NAME}}` | `Claudio` | `Theme Name`, visible title |
| `{{THEME_SLUG}}` | `claudio` | folder name, text domain, asset handles, log tag |
| `{{PREFIX}}` | `claudio` | PHP function prefix (`claudio_enqueue_assets`) |
| `{{PREFIX_UPPER}}` | `CLAUDIO` | PHP constants (`CLAUDIO_VITE_DEV_SERVER`) |
| `{{AUTHOR}}` | `Nerd y sus colaboradores` | `Author` |
| `{{THEME_URI}}` | `https://claudio.com` | `Theme URI` |

The Vite `base` needs no placeholder: `vite.config.ts` derives the theme folder with `basename(import.meta.dirname)`.

## Steps

1. **Detect context.** cwd should be `.../wp-content/themes/<slug>`. Slug = folder name (the script derives it and `PREFIX`/`PREFIX_UPPER`). Ask the user only for what is missing (visible name, author, URI). Never guess author. Also grep the site's `wp-config.php` (`../../../wp-config.php`) for `WP_ENVIRONMENT_TYPE`: it must be `local` or `development`, otherwise dev mode never activates (WP defaults to `production`). Warn the user if not. If the `wp-helper` skill is available, ask now whether to run it at the end (optional; its images helper is recommended in every project, its text helper only if the design has texts with two colors).
2. **Check existing files.** Run a dry run from the theme root (`<skill>` = this skill's folder):
   ```
   node <skill>/scripts/scaffold.mjs --name "<name>" --author "<author>" --uri "<uri>" --dry-run
   ```
   It prints JSON with `create` and `conflicts`. If `conflicts` is non-empty, show them and ask the user, file by file, whether to overwrite or keep. Never decide for them.
3. **Generate files.** Same command without `--dry-run`, plus `--overwrite a,b` / `--skip c,d` covering every conflict (paths exactly as listed). Exit codes: `0` ok, `1` invalid input (fix and ask the user if needed), `2` unresolved conflicts, `3` leftover placeholders (a template uses an unknown `{{KEY}}`: fix the script/template, do not patch output by hand). On non-zero exit nothing is written. Do NOT create `index.html` (not needed in WP themes) nor ACF files (this skill does not decide how field groups are created).
4. **package.json.** If missing: `pnpm init`, then set `"private": true`, `"type": "module"`, `"description": "Tema WordPress <slug>"`, `"license": "UNLICENSED"`, `"engines": { "node": ">=<major of node --version>" }`, scripts `dev: vite` and `build: vite build` only (no `preview`, it does not apply to a WP theme). Remove `main` and the default `test` script.
5. **Install deps.** Security config lives in `pnpm-workspace.yaml` (copied in step 3). Then:
   ```
   pnpm add -D vite@latest tailwindcss@latest @tailwindcss/vite@latest @types/node@^<major of node --version>
   ```
   - `minimumReleaseAge: 1440` (minutes) is the decided value. Respect it. NEVER lower it, pass flags to skip it, edit `.npmrc`/global pnpm config, or use npm/yarn/npx.
   - If pnpm rejects a version as too new, let it resolve the newest allowed one. Report it.
   - If the lockfile fails the policy check (`ERR_PNPM_MINIMUM_RELEASE_AGE_VIOLATION`), run `pnpm clean --lockfile` then `pnpm install`. Report it.
   - `strictDepBuilds` blocks dependency build scripts. If one is blocked, report which and why; allow only the essential ones via `allowBuilds` (the valid pnpm 12 setting name). Never approve blindly.
   - pnpm 12 fails on unknown keys in `pnpm-workspace.yaml` (`ERR_PNPM_UNRECOGNIZED_WORKSPACE_SETTINGS`). Check names against pnpm.io/settings if a key errors.
6. **Verify integrations are still current.**
   - WebFetch `https://tailwindcss.com/docs/installation/using-vite` before trusting `vite.config.ts.tpl` / `input.css.tpl`. If the major changed the plugin name or CSS import, adapt to the docs and update the templates.
   - Grep `node_modules/vite/dist/node/index.d.ts` for `@deprecated` on every option the config uses, including nested ones (e.g. `rolldownOptions` vs `rollupOptions`, `server.ws.host` vs `server.hmr.host`). Read each `@deprecated` line with the property below it (`grep -n -A1 "@deprecated"`): the comment names the replacement, not always the old option. Update the template if something is deprecated.
7. **Validate.** Detect the OS first (`node -p process.platform`: `win32`, `darwin`, `linux`).
   - `php -l` on every PHP file, with the same PHP the Local site runs (another version can flag valid code or miss real errors). Pick it with the script, from the theme root:
     ```
     node <skill>/scripts/local-php.mjs
     ```
     It reads Local's `sites.json`, finds the site that contains the theme and returns its PHP binary (`php`), `version`, `source`, `securityUntil`, `warning` and `notes`. On Windows it looks in `bin/win64/` before `bin/win32/` (newer versions only ship `win64`).
     - `source: "site"`: lint with it, even if a newer PHP is installed.
     - `source: "newest-supported"` (site or its PHP not found) or `"path"` (no Local, `php` from PATH): lint with it and tell the user why, from `notes`.
     - `php: null`: report that PHP lint was skipped.
     - `warning` not null: tell the user, as is. That PHP has no security patches or loses them soon; changing it is the user's call, in Local and on the hosting. Never change the site's PHP.
   - `pnpm build` → confirm `dist/manifest.json` has keys `src/css/input.css` and `src/js/main.js`, and no `hot` file exists. Then delete `dist/`.
   - `pnpm dev` check. Never leave a dev server running when the skill ends.
     - Before starting: port 5173 must be free (`strictPort` fails otherwise). If it is busy, do not kill anything; report the owning process (it may be a leftover Vite from an earlier run) and skip this check.
     - Start `pnpm dev` in background → `hot` appears with `http://localhost:5173`.
     - darwin/linux: send SIGINT to the Vite process (`kill -INT <pid>`) → confirm `hot` disappears and the port is free.
     - win32: SIGINT cannot be delivered from this shell, and stopping the background task does not always kill Vite's `node` (it stays orphaned, holding 5173 and leaving `hot`). Stop it explicitly from PowerShell:
       ```powershell
       $c = Get-NetTCPConnection -LocalPort 5173 -State Listen -ErrorAction SilentlyContinue | Select-Object -First 1
       $p = Get-CimInstance Win32_Process -Filter "ProcessId=$($c.OwningProcess)"
       if ($p.Name -eq 'node.exe' -and $p.CommandLine -like "*<theme path>*vite*") { Stop-Process -Id $p.ProcessId -Force }
       ```
       Only kill a `node.exe` whose command line contains this theme's path and `vite`; anything else, report it and stop. Then confirm 5173 is free and delete `hot` (a forced kill skips Vite's cleanup handler, so `hot` is expected to remain). The `hot` cleanup on Ctrl+C cannot be verified from this shell: tell the user it is verified only when they run `pnpm dev` in their own terminal and press Ctrl+C (optional).
8. Tell user: `pnpm dev`, activate theme in WP admin (on activation the theme creates the page "Inicio" and sets it as the front page, unless the site already has a static front page; if the theme was already active, deactivate and activate it again), and the Deploy rules from the generated `CLAUDE.md`. If the user said yes to `wp-helper` in step 1, run it now.

## Rules baked into templates

- `inc/*.php` start with `defined('ABSPATH') || exit;`.
- Every function/handle prefixed with `{{PREFIX}}`.
- Dev = local environment (`wp_get_environment_type()` is `local`/`development`) AND a `hot` file in the theme root (written by `pnpm dev`, removed on exit/SIGINT/SIGTERM/SIGHUP). Otherwise prod via `dist/manifest.json`.
- Prod never fatals: missing/invalid manifest → enqueue nothing (`error_log` only with `WP_DEBUG`). Manifest is read with `wp_json_file_decode()`.
- Vite scripts always get `type="module"` (dev and prod), never duplicated.
- Tailwind uses automatic class detection: `input.css` is only `@import "tailwindcss";`. Add `@source` only if a path is not detected.
- CSS in dev is enqueued with `<link>` to the Vite server. A PHP edit triggers a full reload either way (the Tailwind Vite plugin sends `full-reload`).
- Escape output: `esc_html`, `esc_url`, `esc_attr`.
- `header.php` calls `wp_body_open()`; `footer.php` calls `wp_footer()`.
- The home is `front-page.php` in the theme root: WordPress uses it alone for the front page, with no template to choose. `inc/crear-inicio.php` creates the page "Inicio" on theme activation and sets it as the front page, only if the site has no static front page yet (never overrides one).
- Other page templates live in `pages/template-<name>.php` with `Template Name:`. Each template calls `get_header()` / `get_footer()` once.
- Page pieces live in `template-parts/`: sections of a single page in `pages/<page>/<section>.php` (the home uses `home/`), pieces reused in 2+ pages or small blocks (card, button) in `components/<name>.php`; a page section that gets a second user moves to `components/`. Include with `get_template_part('template-parts/...', null, $args)` and read `$args` inside, escaping output. `forms/` and `modals/` belong to `wp-form` / `wp-modal`; do not mix them into `components/`.
- New features → new file in `inc/`, required from `functions.php`. Keep `functions.php` only as loader.
- `inc/seguridad.php` is the base hardening, invisible to visitors, the admin, the block editor and the public content API: `/wp-json/wp/v2/users` and `?author=N` closed without a session (user enumeration), no author in oEmbed, no users in the core sitemap, no WordPress version in feeds, XML-RPC off and the admin file editor off. Each measure has a filter to turn it back on (`<prefix>_xmlrpc`, `<prefix>_editor_de_archivos`). **Ask in every project whether XML-RPC is used** (Jetpack, the WordPress mobile app, a client plugin) and, if so, enable it with the filter. Never remove a measure silently. Details and reasons: [references/seguridad.md](references/seguridad.md).
- Deploy: `dist/` is gitignored; build with dev server stopped, upload `dist/` plus modified PHP. Never upload `hot`, `node_modules/`, `src/`, or config files.
