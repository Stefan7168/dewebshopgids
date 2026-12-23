# Design mirror

A private Claude Design canvas that shows every public page of the site 1:1, at 390 px (page "Mobiel") and 1280 px (page "Desktop"), with the local demo data.

- Canvas: https://claude.ai/artifact/3ninZ5dxDXvL1vz59XB8gy (slug `16947f85-e206-486e-847a-431e4c8b97fa`, owner Stefan, private)
- Each artboard is the real rendered HTML of one page plus the site's own compiled CSS (`site.css`, Geist font inlined). Links between mirrored pages work in Play. Scripts are removed, so menus, forms and filters show their first state only.
- The sticky note on each canvas page names the commit it was made from.

## Sync (after every change to `app/`, `components/`, `app/globals.css` or `tailwind.config.ts`)

1. `npm run design:mirror` (needs a local Postgres, same `PGHOST`/`PGPORT`/`PGUSER` as `npm run test:db`). It builds the site with demo data, captures the pages and writes `.design-mirror/` (gitignored). Free, local, no production access.
2. Republish with the Artifacts `publish_files` tool: `slug` above, `base_version` from `get_artifact`, `mode: "replace"`, `files` = the list in `.design-mirror/publish-files.json`. `replace` also removes pages that no longer exist.
3. Check one or two artboards (the artifact-emulator skill, if available) before saying it is done.

A new public route: add it to `ROUTES` in `capture.mjs`. The canvas is generated: edits made on the canvas are overwritten by the next sync, so change the code instead.

Not mirrored: `/admin`, `/beheer`, form results and `/beste` lists (the demo data has too few shops per topic, so every topic is a 404 locally). Dark mode is not mirrored.
