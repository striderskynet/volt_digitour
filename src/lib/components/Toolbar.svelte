<script lang="ts">
  import { studio } from '../state/studio.svelte';
  import { t } from '../i18n.svelte';
  import type { ViewMode } from '../types';
  import Icon from './Icon.svelte';

  const tabs: { id: ViewMode; icon: string; label: string }[] = [
    { id: 'schematic', icon: 'diagram', label: 'Diagram' },
    { id: 'panel', icon: 'panel', label: 'Panel' },
    { id: 'bom', icon: 'list', label: 'Bill of materials' }
  ];

  const contextTitle = $derived(
    studio.ui.mode === 'schematic'
      ? t('Installation diagram')
      : studio.ui.mode === 'panel'
        ? t(studio.allBoards.length > 1 ? 'Electrical panels' : 'Electrical panel')
        : t('Bill of materials')
  );

  function isActive(id: ViewMode): boolean {
    return studio.ui.mode === id;
  }
</script>

<nav class="relative z-20 flex h-[52px] shrink-0 items-center gap-2 border-b border-slate-200/80 bg-white/95 px-2.5 backdrop-blur sm:px-4" aria-label={t('Project views')}>
  <div class="flex min-w-0 flex-1 items-center gap-1">
    <button
      type="button"
      class="btn btn-ghost btn-icon btn-sm lg:hidden"
      title={t('Show / hide component library')}
      aria-label={t('Show or hide component library')}
      onclick={() => studio.toggleLibrary()}
    >
      <Icon name="sidebar" size={18} />
    </button>
    <button
      type="button"
      class="btn btn-ghost btn-icon btn-sm hidden lg:inline-flex"
      title={t('Show / hide component library')}
      aria-label={t('Show or hide component library')}
      aria-pressed={studio.ui.libraryOpen}
      onclick={() => studio.toggleLibrary()}
    >
      <Icon name="sidebar" size={18} />
    </button>
    <span class="ml-1 hidden truncate text-xs font-medium text-slate-500 xl:block">{contextTitle}</span>
  </div>

  <div class="flex shrink-0 items-center gap-1 rounded-xl bg-slate-100 p-1" role="group" aria-label={t('View mode')}>
    {#each tabs as tab (tab.id)}
      <button
        type="button"
        class="flex h-8 items-center justify-center gap-1.5 rounded-lg px-2.5 text-[11px] font-semibold transition sm:px-3 sm:text-xs {isActive(tab.id)
          ? 'bg-white text-slate-900 shadow-sm ring-1 ring-slate-200/70'
          : 'text-slate-500 hover:bg-white/60 hover:text-slate-800'}"
        aria-pressed={isActive(tab.id)}
        title={t(tab.label)}
        aria-label={t(tab.label)}
        onclick={() => studio.setMode(tab.id)}
      >
        <Icon name={tab.icon} size={15} class={isActive(tab.id) ? 'text-blue-600' : ''} />
        <span class="hidden min-[430px]:inline">{t(tab.label)}</span>
      </button>
    {/each}
  </div>

  <div class="flex min-w-0 flex-1 items-center justify-end gap-1">
    <button
      type="button"
      class="btn btn-ghost btn-icon btn-sm hidden sm:inline-flex"
      title={t('A4 printing')}
      aria-label={t('Print on A4')}
      onclick={() => studio.openDialog('print')}
    >
      <Icon name="print" size={17} />
    </button>
    <span class="mr-1 hidden items-center gap-1.5 whitespace-nowrap text-[11px] font-medium text-slate-500 lg:flex">
      <span class="h-1.5 w-1.5 rounded-full bg-emerald-500" aria-hidden="true"></span>
      {t('100% local')}
    </span>
    <button
      type="button"
      class="btn btn-ghost btn-icon btn-sm lg:hidden"
      title={t('Show / hide properties')}
      aria-label={t('Show or hide properties')}
      onclick={() => studio.toggleInspector()}
    >
      <Icon name="sliders" size={18} />
    </button>
    <button
      type="button"
      class="btn btn-ghost btn-icon btn-sm hidden lg:inline-flex"
      title={t('Show / hide properties')}
      aria-label={t('Show or hide properties')}
      aria-pressed={studio.ui.inspectorOpen}
      onclick={() => studio.toggleInspector()}
    >
      <Icon name="sliders" size={18} />
    </button>
  </div>
</nav>
