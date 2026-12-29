# Analytics

Volt Studio loads Google Tag Manager container `GTM-NHZ7KQ9S` from `index.html`:

- The GTM script is the first script in `<head>`.
- The `<noscript>` iframe is the first element inside `<body>`.
- App events are pushed to `window.dataLayer` by `src/lib/analytics.ts`.

## GTM and GA4

`GTM-NHZ7KQ9S` is a Google Tag Manager container ID, not a GA4 measurement ID. GTM loads the container; GA4 receives data only after a Google tag and GA4 event tags are configured inside that container.

Suggested setup inside GTM:

1. Add a Google tag with your GA4 measurement ID (`G-XXXXXXXXXX`) if the container does not already have one.
2. Create Data Layer Variables for the parameters you want to use: `component_type`, `component_category`, `method`, `view_mode`, `export_type`, `template`, `wire_kind`, `category`, `language` and so on.
3. Create GA4 Event tags triggered by the custom events below. Use the same event names and map the Data Layer Variables as event parameters.
4. Preview the container with Tag Assistant, use Volt Studio, then publish the container.

Without a GA4 Measurement ID, this repository cannot send data directly to GA4. If you add a `G-XXXXXXXXXX` ID, the Google tag can be added here or kept inside GTM.

## Events sent to dataLayer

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

The GTM snippet can be checked in the browser console:

```js
window.dataLayer.filter(item => item.event && item.event.startsWith('volt_'))
```

For local development, this shows the events queued even if an ad blocker prevents the GTM script from loading.
