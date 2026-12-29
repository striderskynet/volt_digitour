# Volt Studio

Volt Studio is a local-first workspace for electrical installation diagrams, DIN-rail panel layouts, bills of materials and network inventories. This repository is a complete Svelte 5 rewrite of the original single-file Volt Studio: the editor, state layer, storage and interface were rebuilt from scratch while keeping the 193-component catalog and its drawing conventions.

![Volt Studio diagram view](docs/screenshots/diagram-en.png)

## What it does

- **Installation diagram**: 193 built-in components across 13 categories, custom components, favorites, zones, notes, orthogonal wires with movable segments and detours, multi-selection, align and distribute tools, pan and zoom, and multi-step undo/redo (80 states kept).
- **Drag and drop built for real use**: pointer-based dragging from the library to the canvas, a live ghost and drop hint, port-to-port drag wiring with compatibility feedback, group dragging with attached wire routing, auto-pan near canvas edges, pinch zoom, and a rail drop preview that distinguishes valid slots from occupied ones.
- **DIN panel view**: multiple boards, configurable rows and modules per row, label strip height, row labels, realistic device faces, automatic placement, a reserve tray for unplaced devices, and half-module precision when moving devices on rails.
- **Bill of materials and network inventory**: automatic deduplication, grouped quantities, prices in EUR, search, and CSV export. Network devices keep hostname, IP, MAC, VLAN, gateway, DNS, SSID and link speed fields with validation.
- **Local persistence**: projects are saved automatically in the browser using IndexedDB through Dexie. A project library lets you reopen, duplicate, delete and import projects. JSON files remain available for backup and transfer.
- **Exports**: JSON project, SVG, PNG, BOM CSV, network CSV, a standalone HTML report, and A4 print or PDF with separate panel and diagram pages.
- **Languages**: English (default) and Spanish. A Spanish browser starts in Spanish; everyone else starts in English. The language switch lives in the top bar. French is no longer part of the interface or the catalog.
- **Responsive layout**: the library and inspector become slide-over drawers on phones and tablets.

### Screenshots

| Diagram | Panel |
| --- | --- |
| ![Diagram view](docs/screenshots/diagram-en.png) | ![Panel view](docs/screenshots/panel-en.png) |

| Bill of materials | Spanish interface |
| --- | --- |
| ![Bill of materials](docs/screenshots/bom-en.png) | ![Spanish diagram view](docs/screenshots/diagram-es.png) |

## Tech stack

- Svelte 5 with runes only
- Vite 8 and TypeScript 7
- Tailwind CSS 4
- Preline UI theme and variants (layered into Tailwind; interactive widgets are custom Svelte components)
- Dexie 4 over IndexedDB
- Vitest 5 and svelte-check
- Inter Variable, bundled locally through Fontsource

No backend, no account and no external API are required. The production bundle is static and can be hosted on Vercel, Netlify, Cloudflare Pages or any static host.

## Getting started

Requirements: Node.js 22 or newer (Vite 8 requires Node 20.19+ or 22.12+).

```bash
npm install
npm run dev
```

Open the URL printed by Vite. Other scripts:

```bash
npm run check     # svelte-check with warnings treated as errors
npm test          # Vitest domain suite
npm run build     # production bundle in dist/
npm run preview   # serve the production bundle locally
```

## Database without a backend

Volt Studio uses **IndexedDB** for project data and **localStorage** for small preferences (interface language, favorites, panel visibility).

- Database: `volt-studio`
- Object store: `projects`
- Key: `id` (UUID)
- Indexes: `modifiedAt`, `createdAt`

Every edit schedules an autosave after a short delay. The project library reads summaries from the same store. If IndexedDB is unavailable, the app falls back to a JSON copy in localStorage and shows a warning.

What this gives you:

- Add, edit, delete and reopen as many projects as you need without a server.
- Data survives reloads on the same browser profile. Once the page is loaded, the editor needs no network.
- No size limit tied to a cookie or a small localStorage quota.

What it does not give you:

- Sync between devices or users. Use **Save** / **Import JSON** to move a project, or add a hosted database later.
- Server-side backup. Clearing browser storage removes local projects.

If you later need shared or multi-device data, the smallest upgrade path on Vercel is a hosted Postgres (Neon or Vercel Postgres) behind a few serverless endpoints, or a managed backend such as Supabase or Firebase. That is optional and not included here.

## Deploying to Vercel and volt.digitour.com

The repository includes `vercel.json` with the Vite build and `dist` output.

1. In Vercel, choose **Add New > Project** and import `striderskynet/volt_digitour` from GitHub.
2. Keep the detected framework as **Vite**. Build command: `npm run build`. Output directory: `dist`. Node.js 22 or newer.
3. Deploy. Every push to `main` then triggers a new production deployment.
4. Open **Project Settings > Domains**, add `volt.digitour.com`, and create the DNS record Vercel shows (usually a `CNAME` pointing to `cname.vercel-dns.com`; use the exact value from the Vercel dashboard).
5. Wait for DNS and the TLS certificate to be issued, then open `https://volt.digitour.com`.

The project has no client-side router, so no rewrite rules are needed. `cleanUrls` is enabled for static hosting.

## Where to get more components

The built-in catalog is intentionally generic. For manufacturer-specific devices, the best sources are:

- **[EPLAN Data Portal](https://www.eplan.com/de-de/produkte/eplan-data-portal/)**: manufacturer master data, schematic macros, 2D/3D graphics and documents. Strongest option for panel builders. Access and export formats depend on EPLAN and manufacturer terms.
- **[CADENAS PARTcommunity](https://www.partcommunity.com/)** and **[TraceParts](https://www.traceparts.com/)**: large 2D/3D CAD libraries with electrical ranges from many manufacturers. Most require a free account and have their own download terms.
- **[QElectroTech elements collection](https://github.com/qelectrotech/qelectrotech-elements)**: a large open electrical symbol library (`.elmt` files). Its license permits use inside diagrams without conditions; redistribution outside a diagram requires CC-BY 3.0 attribution, and the files may not be used as machine-learning training data. Read `ELEMENTS.LICENSE` before importing.
- **Manufacturer CAD and BIM portals**: Schneider Electric, ABB, Legrand, Siemens, Eaton, Hager, Phoenix Contact and WAGO publish CAD files, EPLAN macros and BIM objects next to most product references. Search the exact reference plus "CAD", "EPLAN macro" or "BIM".
- **BIM and product data**: BIMobject, Polantis, ETIM and eCl@ss help with structured product attributes and classification.
- **Drafting standards**: IEC 60617 and IEEE 315 define electrical symbols. Use them as the reference when drawing new icons.
- **Icons for the interface**: [Lucide](https://lucide.dev/), [Tabler Icons](https://tabler.io/icons) and [Phosphor](https://phosphoricons.com/) are good permissively licensed icon sets.

Always check the license of each asset before adding it to the built-in catalog. A quick way to add one device now is **Create a component** in the library: it is stored with the project. The built-in catalog lives in `src/lib/data/catalog.json`; each entry has English fields plus `*Es` fields (name, description, defaults, terminal labels), an icon from `icons`, and an optional set of ports.

## Keyboard shortcuts

| Shortcut | Action |
| --- | --- |
| `V` | Select tool |
| `H` or hold `Space` | Pan tool or temporary pan |
| `C` or `W` | Wire tool |
| `Z` | Zone tool |
| `N` | Note tool |
| `F` or `0` | Fit the active view |
| `+` / `-` | Zoom in / out |
| Arrow keys | Nudge selected nodes (Shift for a larger step) |
| `Shift + drag` on empty canvas | Box selection |
| `Esc` | Cancel a drag or wire, leave wire mode, clear selection |
| `Ctrl/Cmd + Z` | Undo |
| `Ctrl/Cmd + Shift + Z` or `Ctrl/Cmd + Y` | Redo |
| `Ctrl/Cmd + C` / `V` / `D` | Copy, paste, duplicate selection |
| `Ctrl/Cmd + A` | Select all nodes |
| `Delete` / `Backspace` | Delete selection |
| `Ctrl/Cmd + S` | Save in the browser and download a JSON copy |
| `Ctrl/Cmd + O` | Open the project library |
| `Ctrl/Cmd + P` | A4 print dialog |
| `?` | Help and shortcuts |

## Project layout

```text
src/
  App.svelte                    Application shell and global shortcuts
  app.css                       Tailwind, Preline layers and print styles
  lib/
    types.ts                    Project, node, edge and board types
    i18n.svelte.ts              English keys and Spanish dictionary lookup
    export.ts                   SVG, PNG, HTML report and download helpers
    data/                       Catalog, icons, categories and Spanish strings
    domain/                     Pure logic: geometry, routing, validation, BOM, panels, templates
    state/                      Reactive studio store, IndexedDB project library, drag state
    components/                 Shell, library, schematic, panel, BOM, inspector and dialogs
    components/inspector/       Inspector sections
    components/dialogs/         Modal dialogs
```

The domain layer is framework-independent and covered by Vitest. Browser verification covers the diagram editor, wiring, zones and notes, panel drag and drop, project library, exports, printing, mobile drawers, and both interface languages.

## Analytics

Google Tag Manager container `GTM-NHZ7KQ9S` and the Google tag for GA4 measurement ID `G-0Z3VSEGHX0` are installed in `index.html`. Page views are handled once by the Google tag inside GTM. Volt Studio sends named `volt_*` events to `window.dataLayer` and directly to GA4 with `gtag('event', ...)` for the main user actions: projects, exports, printing, library use, components, connections, boards and language changes.

Do not add a second Google tag for the same GA4 ID or duplicate GA4 Event tags for the `volt_*` events inside GTM. The full event list, parameters, privacy notes and verification steps are in [docs/analytics.md](docs/analytics.md).

## Notes on this rewrite

- The original app exported a copy of itself plus the project as one standalone HTML file. This rewrite is a hosted Vite application, so that export is now a **standalone HTML report** (diagram, panel and BOM), while JSON export/import covers project portability.
- Projects created with the original v1 format are accepted on import. Custom components from older files are migrated to the English/Spanish catalog fields.
- Project names, node labels and zone labels are user content. They are generated in the current interface language for new projects, but they are not rewritten when you switch languages later. Change the label in the inspector if you want a different language.
- Volt Studio is a drawing, organization and inventory tool. It does not size cables, coordinate protection or verify compliance with electrical codes. Validate every installation with a qualified professional.

## License and credits

MIT. See [LICENSE](LICENSE).

Original Volt Studio by Nicolas Hanteville (2026), MIT licensed. This Svelte 5 rewrite keeps the original component catalog, icon paths and MIT attribution.
