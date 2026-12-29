<script lang="ts">
  import { onDestroy, onMount } from 'svelte';
  import { studio } from './lib/state/studio.svelte';
  import { getLanguage, t } from './lib/i18n.svelte';
  import { moveSelectedNodes, selectedRoutes } from './lib/domain/movement';
  import TopBar from './lib/components/TopBar.svelte';
  import Toolbar from './lib/components/Toolbar.svelte';
  import LibraryPanel from './lib/components/LibraryPanel.svelte';
  import SchematicView from './lib/components/SchematicView.svelte';
  import PanelView from './lib/components/PanelView.svelte';
  import BomView from './lib/components/BomView.svelte';
  import InspectorPanel from './lib/components/InspectorPanel.svelte';
  import ToastStack from './lib/components/ToastStack.svelte';
  import DragGhost from './lib/components/DragGhost.svelte';
  import DialogRoot from './lib/components/DialogRoot.svelte';
  import Icon from './lib/components/Icon.svelte';

  const controller = new AbortController();
  const { signal } = controller;

  const nodeCount = $derived(
    studio.project.nodes.filter(node => node.type !== '__note').reduce((sum, node) => sum + (typeof node.props.quantity === 'number' ? node.props.quantity : 1), 0)
  );
  const edgeCount = $derived(studio.project.edges.length);
  const selectedCount = $derived(studio.ui.edgeId || studio.ui.zoneId ? 1 : studio.ui.selection.length);
  const snapLabel = $derived(studio.project.settings.snap ? t('Snap to grid on') : t('Free placement'));

  function isTypingTarget(target: EventTarget | null): boolean {
    const el = target as HTMLElement | null;
    return !!el && (['INPUT', 'TEXTAREA', 'SELECT'].includes(el.tagName) || el.isContentEditable);
  }

  function onKeydown(event: KeyboardEvent): void {
    const mod = event.ctrlKey || event.metaKey;
    const key = event.key.toLowerCase();
    const typing = isTypingTarget(event.target);

    if (studio.dialog) {
      if (mod && key === 'p') event.preventDefault();
      return;
    }
    if (mod && key === 'p') {
      event.preventDefault();
      studio.openDialog('print');
      return;
    }
    if (mod && (key === 's' || key === 'o')) {
      event.preventDefault();
      if (typing ) (event.target as HTMLElement | null)?.blur?.();
      if (key === 's') void studio.saveProjectFile();
      else studio.openDialog('projects');
      return;
    }
    if (typing || studio.ui.interacting) return;

    if (mod) {
      if (['z', 'y', 'a', 'd', 'c', 'v'].includes(key)) event.preventDefault();
      if (key === 'z') {
        if (event.shiftKey) studio.redo();
        else studio.undo();
        return;
      }
      if (key === 'y') {
        studio.redo();
        return;
      }
      if (key === 'a') {
        studio.selectAll();
        return;
      }
      if (key === 'd') {
        studio.duplicateSelection();
        return;
      }
      if (key === 'c') {
        studio.copySelection();
        return;
      }
      if (key === 'v') {
        studio.pasteSelection();
        return;
      }
      return;
    }
    if (event.altKey) return;

    if (event.key === 'Delete' || event.key === 'Backspace') {
      event.preventDefault();
      studio.deleteSelection();
      return;
    }

    if (['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(event.key)) {
      if (studio.ui.mode !== 'schematic' || !studio.ui.selection.length) return;
      event.preventDefault();
      const step = event.shiftKey ? 100 : studio.project.settings.snap ? 20 : 1;
      const dx = event.key === 'ArrowLeft' ? -step : event.key === 'ArrowRight' ? step : 0;
      const dy = event.key === 'ArrowUp' ? -step : event.key === 'ArrowDown' ? step : 0;
      if (!dx && !dy) return;
      const selected = new Set(studio.ui.selection);
      const originals = studio.project.nodes.filter(node => selected.has(node.id)).map(node => ({ id: node.id, x: node.x, y: node.y }));
      const routes = selectedRoutes(studio.project, selected);
      const before = studio.beginInteraction();
      try {
        moveSelectedNodes(studio.project, originals, routes, dx, dy);
        studio.finishInteraction(before);
      } catch (error) {
        studio.cancelInteraction(before);
        studio.fail(error);
      }
      return;
    }

    if (event.key === '?') {
      event.preventDefault();
      studio.openDialog('help');
      return;
    }
    if (event.key === '0' || key === 'f') {
      event.preventDefault();
      studio.fitActiveView();
      return;
    }
    if (event.key === '+' || event.key === '=') {
      event.preventDefault();
      studio.zoomAt(1.2);
      return;
    }
    if (event.key === '-') {
      event.preventDefault();
      studio.zoomAt(1 / 1.2);
      return;
    }
    if (event.key === 'Escape') {
      studio.cancelWire(true);
      studio.clearSelection();
      studio.closeMobilePanels();
      return;
    }

    const tools: Record<string, 'select' | 'pan' | 'wire' | 'note' | 'zone'> = { v: 'select', h: 'pan', c: 'wire', w: 'wire', n: 'note', z: 'zone' };
    const tool = tools[key];
    if (tool) studio.setTool(tool);
  }

  function flush(): void {
    void studio.flushSave();
  }

  function onVisibility(): void {
    if (document.visibilityState === 'hidden') flush();
  }

  onMount(() => {
    void studio.init();
    window.addEventListener('keydown', onKeydown, { signal });
    window.addEventListener('pagehide', flush, { signal });
    window.addEventListener('beforeunload', flush, { signal });
    document.addEventListener('visibilitychange', onVisibility, { signal });
  });

  onDestroy(() => controller.abort());

  $effect(() => {
    if (!studio.ready) return;
    document.documentElement.lang = getLanguage();
    document.title = t('Volt Studio - Electrical diagrams');
  });
</script>

{#if !studio.ready}
  <div class="flex h-dvh items-center justify-center bg-slate-950 text-white">
    <div class="flex flex-col items-center gap-4">
      <div class="grid h-14 w-14 place-items-center rounded-2xl bg-gradient-to-br from-blue-500 to-blue-700 shadow-lg shadow-blue-900/40">
        <Icon name="bolt" size={28} strokeWidth={2} />
      </div>
      <div class="text-center">
        <p class="text-lg font-semibold tracking-tight">Volt Studio</p>
        <p class="mt-1 text-xs text-slate-400">{t('Loading your workspace…')}</p>
      </div>
      <div class="h-1 w-28 overflow-hidden rounded-full bg-white/10">
        <div class="h-full w-1/2 animate-pulse rounded-full bg-blue-400"></div>
      </div>
    </div>
  </div>
{:else}
  <div class="flex h-dvh min-h-0 flex-col overflow-hidden bg-slate-100 text-slate-900">
    <TopBar />
    <Toolbar />

    <main class="relative flex min-h-0 flex-1 overflow-hidden">
      <LibraryPanel />

      <section class="relative min-h-0 min-w-0 flex-1 overflow-hidden bg-[#f4f6fa]" aria-label={t('Drawing workspace')}>
        <div class="absolute inset-0 {studio.ui.mode !== 'schematic' ? 'hidden' : ''}" aria-hidden={studio.ui.mode !== 'schematic'}>
          <SchematicView />
        </div>
        <div class="absolute inset-0 {studio.ui.mode !== 'panel' ? 'hidden' : ''}" aria-hidden={studio.ui.mode !== 'panel'}>
          <PanelView />
        </div>
        <div class="absolute inset-0 {studio.ui.mode !== 'bom' ? 'hidden' : ''}" aria-hidden={studio.ui.mode !== 'bom'}>
          <BomView />
        </div>
      </section>

      <InspectorPanel />

      {#if studio.ui.mobileLibraryOpen || studio.ui.mobileInspectorOpen}
        <button
          type="button"
          class="fixed inset-0 z-30 bg-slate-900/45 backdrop-blur-[2px] lg:hidden"
          aria-label={t('Close')}
          onclick={() => studio.closeMobilePanels()}
        ></button>
      {/if}
    </main>

    <footer class="relative z-20 flex h-7 shrink-0 items-center justify-between gap-3 border-t border-slate-200/80 bg-white/90 px-3 text-[10.5px] text-slate-500 sm:px-4">
      <span class="min-w-0 truncate">
        {nodeCount} {t('components')} · {edgeCount} {t('connections')}{#if selectedCount} · {selectedCount} {t('selected')}{/if}
      </span>
      <span class="hidden shrink-0 items-center gap-1.5 sm:flex">
        <span class="h-1.5 w-1.5 rounded-full bg-emerald-500" aria-hidden="true"></span>
        100 % local · {snapLabel}
      </span>
    </footer>

    <ToastStack />
    <DragGhost />
    <DialogRoot />
  </div>
{/if}
