# Analytics

Volt Studio uses two Google tags from `index.html`:

- **Google Tag Manager:** container `GTM-NHZ7KQ9S`, with the script in `<head>` and the `<noscript>` iframe at the start of `<body>`.
- **Google tag (gtag.js):** GA4 measurement ID `G-0Z3VSEGHX0`, loaded in `<head>` with `send_page_view: false`.

App events are pushed to `window.dataLayer` and sent to GA4 by `src/lib/analytics.ts`.

## GTM and GA4

The GTM container already includes a Google tag for GA4 measurement ID `G-0Z3VSEGHX0`. The split is intentional:

- **Page views and enhanced measurement:** handled once by the Google tag inside GTM.
- **Custom `volt_*` events:** sent once directly by `gtag('event', ...)` from `src/lib/analytics.ts`, with `send_page_view: false` so page views are not duplicated.
- **dataLayer:** still receives every custom event so future GTM tags and triggers can use it.

Do not add a second Google tag for `G-0Z3VSEGHX0` in GTM, and do not create GTM GA4 Event tags for the `volt_*` events. Both would double-count. If you prefer to manage custom events inside GTM instead, remove the `gtag('event', ...)` call in `src/lib/analytics.ts` and create matching GA4 Event tags in GTM.

## Events sent to dataLayer and GA4

All event names start with `volt_`. Count parameters are numbers, enum-like values are short strings. No project names, node labels, IP or MAC addresses, notes, search text or component names are sent.

| Event | When | Parameters |
| --- | --- | --- |
| `volt_app_ready` | App finished loading | `language`, `fresh_project`, `node_count`, `edge_count`, `custom_components`, `boards` |
| `volt_view_changed` | Diagram, Panel or BOM view opened | `view_mode`, `previous_view` |
| `volt_tool_changed` | Drawing tool selected | `tool` |
| `volt_language_changed` | Interface language changed | `language`, `previous_language` |
| `volt_catalog_filtered` | Library category changed | `category`, `view_mode` |
| `volt_catalog_searched` | Search input idle for 0.8 s | `query_length`, `result_count`, `category` |
| `volt_favorite_toggled` | Favorite star clicked | `catalog_id`, `active` |
| `volt_component_added` | Component added from the library | `component_type`, `component_category`, `modules`, `method` (`click` or `drag`), `view_mode`, `mounted` |
| `volt_custom_component_created` | Custom component created | `component_category`, `modules`, `custom_components` |
| `volt_connection_created` | Two ports connected | `wire_kind`, `method` (`port` or `dialog`), `total_connections` |
| `volt_note_added` | Note placed on the diagram | `view_mode` |
| `volt_zone_added` | Zone drawn | `width`, `height` |
| `volt_route_edited` | Route detour added or route reset | `edit_type` |
| `volt_history_action` | Undo or redo | `action`, `undo_depth`, `redo_depth` |
| `volt_board_added` | Panel added | `board_count` |
| `volt_board_removed` | Panel removed | `board_count` |
| `volt_device_mounted` | Device placed from the inspector | `method`, `view_mode` |
| `volt_device_unmounted` | Device removed from the rail | `view_mode` |
| `volt_device_moved_board` | Device moved to another panel | `method` |
| `volt_devices_auto_placed` | "Place available devices" action | `placed_count`, `unplaced_count` |
| `volt_project_created` | New project from a template | `template`, `custom_name`, `language`, plus counts |
| `volt_project_opened` | Project opened from library or JSON file | `source`, plus counts |
| `volt_project_saved` | Save JSON download started | `export_type`, plus counts |
| `volt_project_renamed` | Project name committed | none |
| `volt_project_duplicated` | Project duplicated | plus counts |
| `volt_project_deleted` | Project deleted | `was_current`, `remaining_projects` |
| `volt_exported` | SVG, PNG, CSV or HTML export started | `export_type`, `view_mode`, plus counts |
| `volt_printed` | Print / PDF button in the A4 dialog | `scope`, `orientation` |

The shared count parameters are `node_count` (notes excluded), `edge_count`, `custom_components` and `boards`.

## Verification

Events can be checked in the browser console:

```js
window.dataLayer.filter(item => item.event && item.event.startsWith('volt_'))
```

For local development, this shows the events queued even if an ad blocker prevents the Google scripts from loading. GA4 Realtime and DebugView should show `page_view` from GTM plus the `volt_*` events from `analytics.ts`. In a production build check of the network requests, `page_view` was requested once, `scroll` was requested once, and `volt_app_ready`, `volt_view_changed` and `volt_component_added` arrived under measurement ID `G-0Z3VSEGHX0`.
