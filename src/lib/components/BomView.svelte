<script lang="ts">
  import { studio } from '../state/studio.svelte';
  import { locale, t } from '../i18n.svelte';
  import { CATEGORIES } from '../data';
  import { bomRows, filterBomRows, filterNetworkNodes, inventoryStats, networkNodes, type BomRow } from '../domain/bom';
  import { catalogName, categoryColor, definitionOf } from '../domain/catalog';
  import { fmtNumber } from '../utils';
  import type { DiagramNode } from '../types';
  import Icon from './Icon.svelte';

  const thClass =
    'sticky top-0 z-10 whitespace-nowrap border-b border-slate-200 bg-slate-50 px-4 py-3 text-[10.5px] font-semibold uppercase tracking-[0.08em] text-slate-500 first:rounded-tl-2xl first:pl-5 last:rounded-tr-2xl last:pr-5';
  const tdClass =
    'border-b border-slate-100 px-4 py-3.5 align-top first:pl-5 last:pr-5 transition-colors group-hover:bg-slate-50/70';
  const tabBase =
    'inline-flex min-h-10 flex-1 items-center justify-center gap-1.5 whitespace-nowrap rounded-lg px-2.5 py-2 text-xs font-semibold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/40 sm:min-h-0 sm:flex-none sm:gap-2 sm:px-3.5 sm:text-[13px]';

  const isNetwork = $derived(studio.ui.bomTab === 'network');
  const rows = $derived.by(() => bomRows(studio.project));
  const filteredRows = $derived.by(() => filterBomRows(rows, studio.ui.bomSearch));
  const nodes = $derived.by(() => networkNodes(studio.project));
  const filteredNodes = $derived.by(() => filterNetworkNodes(nodes, studio.ui.bomSearch, studio.project));
  const stats = $derived.by(() => inventoryStats(studio.project));

  function hexOr(color: string | null | undefined): string {
    return color && /^#[0-9a-fA-F]{6}$/.test(color) ? color : '#5079a6';
  }

  function tileStyle(color: string): string {
    const hex = hexOr(color);
    return `color:${hex};background-color:${hex}14;border-color:${hex}2e`;
  }

  function categoryTint(category: string): string {
    return hexOr(CATEGORIES.find(item => item.name === category || item.nameEs === category)?.color);
  }

  function nodeTint(node: DiagramNode): string {
    return hexOr(categoryColor(definitionOf(studio.project, node)));
  }

  function nodeIcon(node: DiagramNode): string {
    return definitionOf(studio.project, node)?.icon ?? 'network';
  }

  function nodeType(node: DiagramNode): string {
    return catalogName(definitionOf(studio.project, node)) || node.type;
  }

  function specsOf(row: BomRow): string[] {
    const specs: string[] = [];
    if (row.rating) specs.push(/A$/i.test(row.rating.trim()) ? row.rating.trim() : `${row.rating} A`);
    if (row.voltage) specs.push(row.voltage);
    if (row.power) specs.push(row.power);
    if (row.capacity) specs.push(row.capacity);
    if (row.curve) specs.push(row.curve);
    if (row.sensitivity) specs.push(row.sensitivity);
    if (row.differentialType) specs.push(`${t('Type')} ${row.differentialType}`);
    if (row.modules) specs.push(`${row.modules} ${t('mod.')}`);
    return specs;
  }

  function rowTitle(row: BomRow): string {
    return [row.name, row.category, ...specsOf(row), row.reference, row.manufacturer].filter(Boolean).join(' · ');
  }

  function tabClass(active: boolean): string {
    return active
      ? 'bg-white text-blue-700 shadow-sm ring-1 ring-slate-900/5'
      : 'text-slate-500 hover:bg-white/60 hover:text-slate-800';
  }

  function exportCsv(): void {
    if (isNetwork) studio.downloadNetworkCsvFile();
    else studio.downloadBomCsvFile();
  }

  function openNode(id: string): void {
    studio.setMode('schematic');
    studio.revealNode(id);
    // setMode resets the mobile drawers; re-open the inspector so the device can be edited.
    if (typeof window !== 'undefined' && window.innerWidth < 1024) studio.ui.mobileInspectorOpen = true;
  }

  function openNetworkCatalog(): void {
    studio.setMode('schematic');
    studio.setCategory('network');
    studio.setSearch('');
    if (typeof window !== 'undefined' && window.innerWidth < 1024) studio.ui.mobileLibraryOpen = true;
  }
</script>

{#snippet tech(primary: string, secondary: string)}
  <span
    class="block font-mono text-[11px] leading-relaxed [overflow-wrap:anywhere] {primary ? 'text-slate-700' : 'text-slate-400'}">{primary ||
      '-'}</span
  >
  {#if secondary}
    <span class="mt-1 block font-mono text-[11px] leading-relaxed text-slate-500 [overflow-wrap:anywhere]">{secondary}</span>
  {/if}
{/snippet}

<div id="bom-view" class="scrollbar-thin absolute inset-0 overflow-y-auto bg-slate-50/70">
  <div class="mx-auto w-full max-w-6xl px-4 py-6 sm:px-6 sm:py-8 lg:px-8">
    <header class="mb-6 flex flex-col gap-4 sm:mb-8 sm:flex-row sm:items-end sm:justify-between sm:gap-6">
      <div class="min-w-0">
        <p class="text-[11px] font-bold uppercase tracking-[0.16em] text-blue-600">{t('Project inventory')}</p>
        <h1 class="mt-2 text-[26px] font-semibold leading-none tracking-tight text-slate-900 sm:text-3xl">{t('Bill of materials')}</h1>
        <p class="mt-2 max-w-2xl text-[13px] leading-relaxed text-slate-500 sm:mt-2.5 sm:text-sm">
          {t('All diagram and board equipment, without duplicates.')}
        </p>
      </div>
      <button type="button" class="btn btn-primary h-10 w-full shrink-0 px-4 sm:w-auto" onclick={exportCsv}>
        <Icon name="download" size={16} />
        {t('Export CSV')}
      </button>
    </header>

    <div class="mb-5 grid grid-cols-2 gap-3 sm:mb-6 sm:grid-cols-3 sm:gap-4">
      <div class="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-xs sm:p-5">
        <div class="flex items-start justify-between gap-2">
          <div class="min-w-0">
            <div class="text-2xl font-semibold leading-none tracking-tight text-slate-900 tabular-nums sm:text-[28px]">{stats.count}</div>
            <div class="mt-2 text-xs font-medium leading-snug text-slate-500">{t('components')}</div>
          </div>
          <span class="grid h-8 w-8 shrink-0 place-items-center rounded-xl bg-slate-100 text-slate-500">
            <Icon name="list" size={16} />
          </span>
        </div>
      </div>
      <div class="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-xs sm:p-5">
        <div class="flex items-start justify-between gap-2">
          <div class="min-w-0">
            <div class="text-2xl font-semibold leading-none tracking-tight text-slate-900 tabular-nums sm:text-[28px]">{stats.networkCount}</div>
            <div class="mt-2 text-xs font-medium leading-snug text-slate-500">{t('network devices')}</div>
          </div>
          <span class="grid h-8 w-8 shrink-0 place-items-center rounded-xl bg-slate-100 text-slate-500">
            <Icon name="network" size={16} />
          </span>
        </div>
      </div>
      <div class="col-span-2 rounded-2xl border border-slate-200/80 bg-white p-4 shadow-xs sm:col-span-1 sm:p-5">
        <div class="flex items-start justify-between gap-2">
          <div class="min-w-0">
            <div class="text-2xl font-semibold leading-none tracking-tight text-slate-900 tabular-nums sm:text-[28px]">
              {fmtNumber(stats.total, locale())} €
            </div>
            <div class="mt-2 text-xs font-medium leading-snug text-slate-500 tabular-nums">
              {stats.priced} / {stats.count} {t('prices entered')}
            </div>
          </div>
          <span class="grid h-8 w-8 shrink-0 place-items-center rounded-xl bg-slate-100 text-slate-500">
            <Icon name="meter" size={16} />
          </span>
        </div>
      </div>
    </div>

    <div class="mb-3 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
      <div
        class="flex w-full items-center gap-1 rounded-xl border border-slate-200/80 bg-slate-100/80 p-1 sm:w-auto"
        role="group"
        aria-label={t('Inventory type')}
      >
        <button
          type="button"
          aria-pressed={!isNetwork}
          class="{tabBase} {tabClass(!isNetwork)}"
          onclick={() => studio.setBomTab('material')}
        >
          <Icon name="list" size={16} />
          {t('All equipment')}
        </button>
        <button
          type="button"
          aria-pressed={isNetwork}
          class="{tabBase} {tabClass(isNetwork)}"
          onclick={() => studio.setBomTab('network')}
        >
          <Icon name="network" size={16} />
          {t('Network · IP / MAC')}
        </button>
      </div>
      {#if isNetwork && nodes.length > 0}
        <button
          type="button"
          class="btn btn-secondary btn-sm h-9 w-full sm:w-auto"
          onclick={() => studio.downloadNetworkCsvFile()}
        >
          <Icon name="download" size={15} />
          {t('Export network · CSV')}
        </button>
      {/if}
    </div>

    <div class="mb-4 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between sm:gap-4">
      <label class="relative block w-full sm:max-w-md">
        <span class="pointer-events-none absolute inset-y-0 left-0 z-10 grid w-10 place-items-center text-slate-400" aria-hidden="true">
          <Icon name="search" size={17} />
        </span>
        <input
          id="bomSearch"
          type="search"
          class="input h-10 rounded-xl pl-10 pr-3 text-[13px]"
          value={studio.ui.bomSearch}
          placeholder={t('Search a name, tag or IP address…')}
          aria-label={t('Search the bill of materials')}
          autocomplete="off"
          spellcheck="false"
          enterkeyhint="search"
          oninput={event => studio.setBomSearch(event.currentTarget.value)}
        />
      </label>
      <span class="shrink-0 text-xs text-slate-500 tabular-nums" aria-live="polite">
        {#if isNetwork}
          <strong class="font-semibold text-slate-700">{filteredNodes.length}</strong> {t('device(s)')}
        {:else}
          <strong class="font-semibold text-slate-700">{filteredRows.length}</strong> {t('item type(s)')}
        {/if}
      </span>
    </div>

    {#if isNetwork}
      {#if filteredNodes.length === 0}
        <div class="rounded-2xl border border-slate-200/80 bg-white px-6 py-14 text-center shadow-xs sm:py-16">
          <div class="mx-auto mb-4 grid h-12 w-12 place-items-center rounded-2xl bg-slate-100 text-slate-400">
            <Icon name={nodes.length === 0 ? 'network' : 'search'} size={22} />
          </div>
          {#if nodes.length === 0}
            <strong class="block text-sm font-semibold text-slate-700">{t('No network devices')}</strong>
            <p class="mx-auto mt-1.5 max-w-md text-[13px] leading-relaxed text-slate-500">
              {t('Add a gateway, switch, NAS, PC or Wi-Fi access point from the catalogue.')}
            </p>
            <button type="button" class="btn btn-secondary mt-5" onclick={openNetworkCatalog}>
              <Icon name="router" size={16} />
              {t('Open network catalogue')}
            </button>
          {:else}
            <strong class="block text-sm font-semibold text-slate-700">{t('No results')}</strong>
            <p class="mx-auto mt-1.5 max-w-md text-[13px] leading-relaxed text-slate-500">
              {t('Try another search term.')}
            </p>
          {/if}
        </div>
      {:else}
        <div class="scrollbar-thin overflow-x-auto rounded-2xl border border-slate-200/80 bg-white shadow-xs xl:overflow-x-visible">
          <table class="w-full min-w-[1040px] border-separate border-spacing-0 text-left text-[13px]">
            <caption class="sr-only">{t('Network · IP / MAC')}</caption>
            <thead>
              <tr>
                <th scope="col" class="{thClass} min-w-[220px] text-left">{t('Device')}</th>
                <th scope="col" class="{thClass} min-w-[115px] text-left">{t('Hostname')}</th>
                <th scope="col" class="{thClass} min-w-[145px] text-left">{t('IP address')}</th>
                <th scope="col" class="{thClass} min-w-[140px] text-left">{t('MAC address')}</th>
                <th scope="col" class="{thClass} min-w-[125px] text-left">{t('Addressing / VLAN')}</th>
                <th scope="col" class="{thClass} min-w-[125px] text-left">{t('Wi-Fi / link speed')}</th>
                <th scope="col" class="{thClass} min-w-[155px] text-left">{t('Gateway / DNS')}</th>
              </tr>
            </thead>
            <tbody
              class="[&>tr:last-child>td]:border-b-0 [&>tr:last-child>td:first-child]:rounded-bl-2xl [&>tr:last-child>td:last-child]:rounded-br-2xl"
            >
              {#each filteredNodes as node (node.id)}
                <tr class="group">
                  <td class="{tdClass} min-w-[220px]">
                    <button
                      type="button"
                      class="group/node -my-1 flex min-h-11 w-full max-w-[280px] items-center gap-3 rounded-xl px-1 py-1 text-left outline-none transition hover:bg-slate-50 focus-visible:ring-2 focus-visible:ring-blue-500/40"
                      onclick={() => openNode(node.id)}
                      title={t('Edit in diagram')}
                    >
                      <span class="grid h-9 w-9 shrink-0 place-items-center rounded-xl border" style={tileStyle(nodeTint(node))}>
                        <Icon name={nodeIcon(node)} size={18} />
                      </span>
                      <span class="min-w-0 flex-1">
                        <span
                          class="block text-[13px] font-semibold leading-snug text-slate-800 [overflow-wrap:anywhere] transition group-hover/node:text-blue-700"
                        >
                          {node.label || '-'}
                        </span>
                        <span class="mt-0.5 block text-[11px] leading-snug text-slate-500 [overflow-wrap:anywhere]">
                          {node.tag ? `${node.tag} · ` : ''}{nodeType(node)}
                        </span>
                      </span>
                      <span
                        class="grid h-7 w-7 shrink-0 place-items-center rounded-lg border border-slate-200 bg-white text-slate-400 shadow-xs transition group-hover/node:border-blue-200 group-hover/node:text-blue-600"
                        aria-hidden="true"
                      >
                        <Icon name="edit" size={14} />
                      </span>
                    </button>
                  </td>
                  <td class={tdClass}>{@render tech(node.props.hostname ?? '', '')}</td>
                  <td class={tdClass}>{@render tech(node.props.ip ?? '', node.props.subnet ?? '')}</td>
                  <td class={tdClass}>{@render tech(node.props.mac ?? '', '')}</td>
                  <td class={tdClass}>
                    {@render tech(node.props.networkMode === 'static' ? t('Static') : 'DHCP', node.props.vlan ? `VLAN ${node.props.vlan}` : '')}
                  </td>
                  <td class={tdClass}>{@render tech(node.props.ssid ?? '', node.props.linkSpeed ?? '')}</td>
                  <td class={tdClass}>{@render tech(node.props.gateway ?? '', node.props.dns ?? '')}</td>
                </tr>
              {/each}
            </tbody>
          </table>
        </div>
      {/if}
    {:else if filteredRows.length === 0}
      <div class="rounded-2xl border border-slate-200/80 bg-white px-6 py-14 text-center shadow-xs sm:py-16">
        <div class="mx-auto mb-4 grid h-12 w-12 place-items-center rounded-2xl bg-slate-100 text-slate-400">
          <Icon name={rows.length === 0 ? 'box' : 'search'} size={22} />
        </div>
        {#if rows.length === 0}
          <strong class="block text-sm font-semibold text-slate-700">{t('No equipment to display')}</strong>
          <p class="mx-auto mt-1.5 max-w-md text-[13px] leading-relaxed text-slate-500">
            {t('Add your first components in Diagram view.')}
          </p>
          <button type="button" class="btn btn-secondary mt-5" onclick={() => studio.setMode('schematic')}>
            <Icon name="diagram" size={16} />
            {t('Open diagram')}
          </button>
        {:else}
          <strong class="block text-sm font-semibold text-slate-700">{t('No results')}</strong>
          <p class="mx-auto mt-1.5 max-w-md text-[13px] leading-relaxed text-slate-500">
            {t('Try another search term.')}
          </p>
        {/if}
      </div>
    {:else}
      <div class="scrollbar-thin overflow-x-auto rounded-2xl border border-slate-200/80 bg-white shadow-xs xl:overflow-x-visible">
        <table class="w-full min-w-[780px] border-separate border-spacing-0 text-left text-[13px]">
          <caption class="sr-only">{t('All equipment')}</caption>
          <thead>
            <tr>
              <th scope="col" class="{thClass} min-w-[200px] text-left">{t('Component')}</th>
              <th scope="col" class="{thClass} min-w-[130px] text-left">{t('Tags / rooms')}</th>
              <th scope="col" class="{thClass} min-w-[170px] text-left">{t('Specifications per item')}</th>
              <th scope="col" class="{thClass} text-right">{t('Qty')}</th>
              <th scope="col" class="{thClass} min-w-[110px] text-left">{t('Reference')}</th>
              <th scope="col" class="{thClass} text-right">{t('Unit price')}</th>
              <th scope="col" class="{thClass} text-right">{t('Total')}</th>
            </tr>
          </thead>
          <tbody
            class="[&>tr:last-child>td]:border-b-0 [&>tr:last-child>td:first-child]:rounded-bl-2xl [&>tr:last-child>td:last-child]:rounded-br-2xl"
          >
            {#each filteredRows as row (row.key)}
              <tr class="group">
                <td class="{tdClass} min-w-[200px]">
                  <div class="flex items-center gap-3">
                    <span class="grid h-9 w-9 shrink-0 place-items-center rounded-xl border" style={tileStyle(categoryTint(row.category))}>
                      <Icon name={row.icon} size={18} />
                    </span>
                    <span class="min-w-0">
                      <span class="block text-[13px] font-semibold leading-snug text-slate-800 [overflow-wrap:anywhere]" title={rowTitle(row)}>
                        {row.name}
                      </span>
                      <span class="mt-0.5 block text-[11px] leading-snug text-slate-500 [overflow-wrap:anywhere]">{row.category || '-'}</span>
                    </span>
                  </div>
                </td>
                <td class="{tdClass} min-w-[130px]">
                  {#if row.tags.some(Boolean)}
                    <div class="flex flex-wrap gap-1">
                      {#each row.tags.filter(Boolean) as tag, index (index)}
                        <span
                          class="inline-flex items-center rounded-md border border-slate-200/80 bg-slate-50 px-1.5 py-0.5 font-mono text-[10.5px] font-medium leading-snug text-slate-600"
                        >
                          {tag}
                        </span>
                      {/each}
                    </div>
                  {/if}
                  {#if row.locations.length > 0}
                    <div class="mt-1 text-[11px] leading-relaxed text-slate-500 [overflow-wrap:anywhere]">{row.locations.join(', ')}</div>
                  {/if}
                  {#if row.hostname}
                    <div class="mt-1 font-mono text-[11px] leading-relaxed text-slate-500 [overflow-wrap:anywhere]">{row.hostname}</div>
                  {/if}
                  {#if !row.tags.some(Boolean) && row.locations.length === 0 && !row.hostname}
                    <span class="text-slate-400">-</span>
                  {/if}
                </td>
                <td class="{tdClass} min-w-[170px]" title={rowTitle(row)}>
                  {#if row.ip || row.mac}
                    <span
                      class="block font-mono text-[11px] leading-relaxed [overflow-wrap:anywhere] {row.ip ? 'text-slate-700' : 'text-slate-400'}"
                    >
                      {row.ip || '-'}
                    </span>
                    {#if row.mac}
                      <span class="mt-1 block font-mono text-[11px] leading-relaxed text-slate-500 [overflow-wrap:anywhere]">{row.mac}</span>
                    {/if}
                  {:else}
                    <span class="block text-[12px] leading-relaxed text-slate-600 [overflow-wrap:anywhere]">
                      {specsOf(row).join(' · ') || '-'}
                    </span>
                  {/if}
                </td>
                <td class="{tdClass} whitespace-nowrap text-right">
                  <span
                    class="inline-flex min-w-7 items-center justify-center rounded-lg border border-slate-200/70 bg-slate-50 px-2 py-0.5 text-xs font-semibold text-slate-700 tabular-nums"
                  >
                    {row.quantity}
                  </span>
                </td>
                <td class="{tdClass} min-w-[110px]">
                  <span class="block text-[12.5px] font-medium leading-snug text-slate-700 [overflow-wrap:anywhere]">{row.reference || '-'}</span>
                  {#if row.manufacturer}
                    <span class="mt-0.5 block text-[11px] leading-snug text-slate-500 [overflow-wrap:anywhere]">{row.manufacturer}</span>
                  {/if}
                </td>
                <td class="{tdClass} whitespace-nowrap text-right">
                  {#if row.hasPrice}
                    <span class="text-[12.5px] font-medium text-slate-700 tabular-nums">{fmtNumber(row.price, locale())} €</span>
                  {:else}
                    <span class="text-slate-400">-</span>
                  {/if}
                </td>
                <td class="{tdClass} whitespace-nowrap text-right">
                  {#if row.hasPrice}
                    <span class="text-[12.5px] font-semibold text-slate-900 tabular-nums">{fmtNumber(row.price * row.quantity, locale())} €</span>
                  {:else}
                    <span class="text-slate-400">-</span>
                  {/if}
                </td>
              </tr>
            {/each}
          </tbody>
        </table>
      </div>
    {/if}

    <p class="mx-0.5 mt-5 max-w-3xl text-xs leading-relaxed text-slate-400">
      {t('The budget includes only the prices you entered. Notes and zones are not equipment. Catalogue values are generic.')}
    </p>
  </div>
</div>
