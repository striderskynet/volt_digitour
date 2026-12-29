<script lang="ts">
  import { onDestroy } from 'svelte';
  import { studio } from '../state/studio.svelte';
  import { dragState, endCatalogDrag, moveCatalogDrag, startCatalogDrag } from '../state/drag.svelte';
  import { t } from '../i18n.svelte';
  import { CATEGORIES } from '../data';
  import { catalogName, categoryColor, categoryName, matchesCatalogSearch } from '../domain/catalog';
  import { track } from '../analytics';
  import type { CatalogItem } from '../types';
  import Dropdown from './Dropdown.svelte';
  import Icon from './Icon.svelte';

  const categoryOptions = $derived.by(() => [
    { value: 'all', label: t('All'), icon: 'grid' },
    { value: 'installation', label: t('Your photos'), icon: 'home' },
    { value: 'din', label: t('Panel / DIN rail'), icon: 'table' },
    ...CATEGORIES.map(category => ({ value: category.id, label: categoryName(category), icon: category.icon })),
    { value: 'custom', label: t('My components'), icon: 'plus' },
    { value: 'favorites', label: `★ ${t('Favourites')}`, icon: 'check' }
  ]);

  const filtered = $derived.by(() => {
    const category = studio.ui.category;
    const favs = new Set(studio.favorites);
    const customIds = new Set(studio.project.custom.map(item => item.id));
    return studio.catalog.filter(def => {
      const inCategory =
        category === 'all' ||
        (category === 'installation' && !!def.photoPreset) ||
        (category === 'din' && def.modules > 0) ||
        (category === 'favorites' && favs.has(def.id)) ||
        (category === 'custom' && customIds.has(def.id)) ||
        def.category === category;
      return inCategory && matchesCatalogSearch(def, studio.ui.search);
    });
  });

  const groups = $derived.by(() => {
    const category = studio.ui.category;
    if (studio.ui.search.trim() || category !== 'all') {
      return [{ id: 'results', label: '', color: '', items: filtered }];
    }
    const result: { id: string; label: string; color: string; items: CatalogItem[] }[] = [];
    for (const cat of CATEGORIES) {
      const items = filtered.filter(def => def.category === cat.id);
      if (items.length) result.push({ id: cat.id, label: categoryName(cat), color: cat.color, items });
    }
    const extra = filtered.filter(def => !CATEGORIES.some(cat => cat.id === def.category));
    if (extra.length) result.push({ id: 'custom', label: t('My components'), color: '#586d87', items: extra });
    return result;
  });

  const countText = $derived(
    filtered.length === studio.catalog.length ? String(studio.catalog.length) : `${filtered.length} / ${studio.catalog.length}`
  );

  let searchTrackTimer: ReturnType<typeof setTimeout> | undefined;
  let lastTrackedSearch = '';
  $effect(() => {
    const term = studio.ui.search.trim();
    const count = filtered.length;
    const category = studio.ui.category;
    if (searchTrackTimer) clearTimeout(searchTrackTimer);
    if (!term) {
      lastTrackedSearch = '';
      return;
    }
    searchTrackTimer = setTimeout(() => {
      if (studio.ui.search.trim() === term && lastTrackedSearch !== term) {
        lastTrackedSearch = term;
        track('volt_catalog_searched', { query_length: term.length, result_count: count, category });
      }
    }, 800);
    return () => {
      if (searchTrackTimer) clearTimeout(searchTrackTimer);
    };
  });

  let press: { id: string; x: number; y: number; pointerId: number; touch: boolean } | null = null;
  let activeCard: HTMLElement | null = null;
  let suppressClick = false;

  function isFavorite(id: string): boolean {
    return studio.favorites.includes(id);
  }

  function closeDrawerOnSmall(): void {
    if (typeof window !== 'undefined' && window.innerWidth < 1024) studio.closeMobilePanels();
  }

  function handlePointerDown(event: PointerEvent, def: CatalogItem): void {
    if (event.pointerType === 'mouse' && event.button !== 0) return;
    const target = event.target as HTMLElement;
    if (event.pointerType !== 'mouse' && !target.closest('[data-drag-handle]')) return;
    event.preventDefault();
    press = { id: def.id, x: event.clientX, y: event.clientY, pointerId: event.pointerId, touch: event.pointerType !== 'mouse' };
    activeCard = event.currentTarget as HTMLElement;
    try {
      activeCard.setPointerCapture(event.pointerId);
    } catch {
      // Pointer capture can fail when the pointer is already released.
    }
  }

  function handlePointerMove(event: PointerEvent): void {
    if (!press || event.pointerId !== press.pointerId) return;
    if (!dragState.active && Math.hypot(event.clientX - press.x, event.clientY - press.y) > 6) {
      const def = studio.catalog.find(item => item.id === press!.id);
      if (!def) return;
      startCatalogDrag({ catalogId: def.id, name: catalogName(def), icon: def.icon, color: categoryColor(def) }, event.clientX, event.clientY, event.pointerType);
    }
    if (dragState.active) {
      event.preventDefault();
      moveCatalogDrag(event.clientX, event.clientY);
    }
  }

  function releaseCapture(pointerId: number): void {
    try {
      activeCard?.releasePointerCapture(pointerId);
    } catch {
      // Capture was already released.
    }
    activeCard = null;
  }

  function handlePointerUp(event: PointerEvent): void {
    if (!press || event.pointerId !== press.pointerId) return;
    const current = press;
    press = null;
    releaseCapture(event.pointerId);
    suppressClick = true;
    setTimeout(() => (suppressClick = false), 0);
    if (dragState.active) {
      const id = dragState.catalogId;
      endCatalogDrag();
      studio.dropCatalog(id, event.clientX, event.clientY);
      closeDrawerOnSmall();
      return;
    }
    if (event.type === 'pointerup') {
      studio.addNodeFromLibrary(current.id);
      closeDrawerOnSmall();
    }
  }

  function handlePointerCancel(event: PointerEvent): void {
    if (!press || event.pointerId !== press.pointerId) return;
    press = null;
    releaseCapture(event.pointerId);
    endCatalogDrag();
  }

  function handleClick(event: MouseEvent, def: CatalogItem): void {
    if (suppressClick) {
      suppressClick = false;
      event.preventDefault();
      return;
    }
    // Keyboard activation (Enter/Space) and taps that did not start a pointer drag.
    studio.addNodeFromLibrary(def.id);
    closeDrawerOnSmall();
  }

  onDestroy(() => {
    endCatalogDrag();
    press = null;
  });
</script>

<aside
  class="fixed inset-y-0 left-0 z-40 flex w-[min(322px,88vw)] shrink-0 flex-col border-r border-slate-200/80 bg-white shadow-2xl transition-transform duration-200 ease-out lg:static lg:z-auto lg:translate-x-0 lg:shadow-none {studio.ui.mobileLibraryOpen
    ? 'translate-x-0'
    : '-translate-x-full'} {studio.ui.libraryOpen ? 'lg:flex' : 'lg:hidden'}"
  aria-label={t('Component library')}
>
  <div class="flex h-14 shrink-0 items-center justify-between gap-2 px-4">
    <h2 class="flex items-center gap-2 text-sm font-semibold text-slate-900">
      {t('Library')}
      <span class="rounded-md bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold tabular-nums text-slate-500" title={t('components')}>{countText}</span>
    </h2>
    <button type="button" class="btn btn-ghost btn-icon btn-sm lg:hidden" aria-label={t('Close')} onclick={() => studio.closeMobilePanels()}>
      <Icon name="close" size={18} />
    </button>
  </div>

  <div class="shrink-0 space-y-2.5 px-3.5 pb-3">
    <div class="relative">
      <Icon name="search" size={16} class="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
      <input
        type="search"
        class="input h-9 py-0 pl-9 pr-8 text-[13px]"
        placeholder={t('Search components…')}
        aria-label={t('Search components')}
        autocomplete="off"
        value={studio.ui.search}
        oninput={event => studio.setSearch(event.currentTarget.value)}
      />
      {#if studio.ui.search}
        <button
          type="button"
          class="absolute right-2 top-1/2 flex h-6 w-6 -translate-y-1/2 items-center justify-center rounded-md text-slate-400 transition hover:bg-slate-100 hover:text-slate-700"
          aria-label={t('Clear search')}
          onclick={() => studio.setSearch('')}
        >
          <Icon name="close" size={14} />
        </button>
      {/if}
    </div>

    <div class="flex items-center gap-2">
      <Dropdown
        value={studio.ui.category}
        options={categoryOptions}
        onchange={value => studio.setCategory(String(value))}
        ariaLabel={t('Component categories')}
        size="sm"
        class="min-w-0 flex-1"
      />
      <button
        type="button"
        class="btn btn-secondary btn-icon btn-sm shrink-0"
        title={t('Create a component')}
        aria-label={t('Create a component')}
        onclick={() => studio.openDialog('custom')}
      >
        <Icon name="plus" size={16} />
      </button>
    </div>
  </div>

  <div class="scrollbar-thin min-h-0 flex-1 overflow-y-auto px-2 pb-3">
    {#if !filtered.length}
      <div class="mx-1 mt-6 flex flex-col items-center gap-2 rounded-2xl border border-dashed border-slate-200 bg-slate-50/60 px-4 py-8 text-center">
        <span class="flex h-11 w-11 items-center justify-center rounded-xl bg-white text-slate-400 shadow-xs ring-1 ring-slate-200/70">
          <Icon name="search" size={22} />
        </span>
        <strong class="text-[13px] font-semibold text-slate-700">{t('No components')}</strong>
        <p class="hint max-w-[220px]">{t('Try another keyword or create your own component.')}</p>
        <button type="button" class="btn btn-secondary btn-sm mt-1" onclick={() => studio.openDialog('custom')}>
          <Icon name="plus" size={14} />
          {t('Create a component')}
        </button>
      </div>
    {:else}
      {#each groups as group (group.id)}
        {#if group.label}
          <div class="flex items-center gap-2 px-2 pb-1.5 pt-3.5 text-[10px] font-bold uppercase tracking-[0.12em] text-slate-400">
            <span>{group.label}</span>
            <span class="h-px flex-1 bg-slate-100"></span>
          </div>
        {/if}
        <div class="space-y-0.5">
          {#each group.items as def (def.id)}
            <div class="group/card relative">
              <button
                type="button"
                class="flex w-full cursor-grab items-center gap-2.5 rounded-xl border border-transparent px-2 py-2 pr-12 text-left transition hover:border-slate-200 hover:bg-slate-50 hover:shadow-xs active:cursor-grabbing"
                title="{t('Add ')}{catalogName(def)}{t(' - or drag onto the diagram')}"
                aria-label="{t('Add ')}{catalogName(def)}"
                onpointerdown={event => handlePointerDown(event, def)}
                onpointermove={handlePointerMove}
                onpointerup={handlePointerUp}
                onpointercancel={handlePointerCancel}
                onclick={event => handleClick(event, def)}
              >
                <span
                  class="flex h-10 w-10 shrink-0 items-center justify-center rounded-[11px]"
                  style="color: {categoryColor(def)}; background: {categoryColor(def)}15;"
                >
                  <Icon name={def.icon} size={21} strokeWidth={1.6} />
                </span>
                <span class="min-w-0 flex-1">
                  <span class="block text-[12.5px] font-semibold leading-snug text-slate-800 line-clamp-2">{catalogName(def)}</span>
                  <span class="mt-0.5 block truncate text-[10.5px] leading-snug text-slate-400">
                    {#if def.modules}
                      {def.modules} {def.modules > 1 ? t('DIN modules') : t('DIN module')}
                    {:else}
                      {categoryName(CATEGORIES.find(cat => cat.id === def.category) ?? def.category)}
                    {/if}
                  </span>
                </span>
                <span data-drag-handle class="pointer-events-none absolute right-2.5 top-1/2 flex h-6 w-5 -translate-y-1/2 touch-none items-center justify-center text-slate-300 opacity-0 transition group-hover/card:opacity-100" aria-hidden="true">
                  <svg width="12" height="16" viewBox="0 0 12 16" fill="currentColor">
                    <circle cx="3" cy="3" r="1.3"/><circle cx="9" cy="3" r="1.3"/>
                    <circle cx="3" cy="8" r="1.3"/><circle cx="9" cy="8" r="1.3"/>
                    <circle cx="3" cy="13" r="1.3"/><circle cx="9" cy="13" r="1.3"/>
                  </svg>
                </span>
              </button>
              <button
                type="button"
                class="absolute right-1.5 top-1/2 flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded-lg text-sm transition {isFavorite(def.id) ? 'text-amber-500' : 'text-slate-300 hover:bg-white hover:text-amber-500'}"
                title={isFavorite(def.id) ? t('Remove from favourites') : t('Add to favourites')}
                aria-label="{isFavorite(def.id) ? t('Remove from favourites') : t('Add to favourites')} : {catalogName(def)}"
                aria-pressed={isFavorite(def.id)}
                onclick={() => studio.toggleFavorite(def.id)}
              >
                {isFavorite(def.id) ? '★' : '☆'}
              </button>
            </div>
          {/each}
        </div>
      {/each}
    {/if}
  </div>

  <div class="flex shrink-0 items-center gap-1.5 border-t border-slate-100 bg-slate-50/60 px-3 py-2.5">
    <button type="button" class="btn btn-secondary btn-sm min-w-0 flex-1 justify-start px-2.5" onclick={() => studio.openDialog('custom')}>
      <Icon name="plus" size={15} />
      <span class="truncate">{t('Create a component')}</span>
    </button>
    <button type="button" class="btn btn-ghost btn-icon btn-sm" title={t('Guide and shortcuts')} aria-label={t('Guide and shortcuts')} onclick={() => studio.openDialog('help')}>
      <Icon name="help" size={18} />
    </button>
  </div>
</aside>
