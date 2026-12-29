<script lang="ts">
  import { studio } from '../state/studio.svelte';
  import { getLanguage, t } from '../i18n.svelte';
  import type { Language } from '../types';
  import ActionMenu from './ActionMenu.svelte';
  import Dropdown from './Dropdown.svelte';
  import Icon from './Icon.svelte';

  const languageOptions = [
    { value: 'en', label: 'English' },
    { value: 'es', label: 'Español' }
  ];

  const saveText = $derived(
    studio.saveState === 'saving'
      ? t('Saving…')
      : studio.saveState === 'error'
        ? t('Save a JSON file')
        : studio.saveState === 'saved'
          ? t('Saved on this device')
          : t('Ready · local autosave')
  );

  const moreItems = $derived.by(() => [
    { id: 'json', label: t('Save project JSON'), icon: 'save', shortcut: 'Ctrl S', onSelect: () => void studio.saveProjectFile() },
    { id: 'projects', label: t('My projects'), icon: 'folder', onSelect: () => studio.openDialog('projects') },
    { id: 'svg', label: t('Export drawing · SVG'), icon: 'download', separatorBefore: true, onSelect: () => studio.downloadSvgFile() },
    { id: 'png', label: t('Export drawing · PNG'), icon: 'download', onSelect: () => void studio.downloadPngFile() },
    { id: 'csv', label: t('Export equipment · CSV'), icon: 'list', onSelect: () => studio.downloadBomCsvFile() },
    { id: 'network', label: t('Export network · CSV'), icon: 'network', onSelect: () => studio.downloadNetworkCsvFile() },
    { id: 'html', label: t('Export report · HTML'), icon: 'box', onSelect: () => studio.downloadHtmlReportFile() },
    { id: 'print', label: t('A4 printing'), icon: 'print', separatorBefore: true, shortcut: 'Ctrl P', onSelect: () => studio.openDialog('print') },
    { id: 'help', label: t('Guide and shortcuts'), icon: 'help', shortcut: '?', onSelect: () => studio.openDialog('help') }
  ]);
</script>

<header class="relative z-30 flex h-[58px] shrink-0 items-center gap-2 border-b border-slate-200/80 bg-white px-3 sm:gap-3 sm:px-4">
  <div class="flex shrink-0 items-center gap-2.5" aria-label="Volt Studio">
    <div class="grid h-9 w-9 place-items-center rounded-xl bg-gradient-to-br from-blue-500 to-blue-700 text-white shadow-md shadow-blue-600/25">
      <Icon name="bolt" size={20} strokeWidth={2} />
    </div>
    <div class="hidden items-baseline gap-1.5 sm:flex">
      <span class="text-[18px] font-bold leading-none tracking-[-0.03em] text-slate-900">Volt</span>
      <span class="text-[18px] font-normal leading-none tracking-[-0.02em] text-slate-500">Studio</span>
    </div>
  </div>

  <div class="hidden h-7 w-px shrink-0 bg-slate-200 md:block" aria-hidden="true"></div>

  <div class="flex min-w-0 flex-1 flex-col justify-center gap-0.5">
    <label for="projectName" class="sr-only">{t('Project name')}</label>
    <input
      id="projectName"
      class="w-full max-w-[360px] truncate rounded-md border border-transparent bg-transparent px-1.5 py-0.5 text-[13px] font-semibold text-slate-900 outline-none transition hover:border-slate-200 hover:bg-slate-50 focus:border-blue-300 focus:bg-white focus:ring-2 focus:ring-blue-500/15"
      value={studio.project.name}
      maxlength="120"
      autocomplete="off"
      spellcheck="false"
      title={t('Rename project')}
      onchange={event => studio.renameProject(event.currentTarget.value)}
    />
    <div class="flex items-center gap-1.5 px-1.5 text-[11px] leading-none {studio.saveState === 'error' ? 'text-rose-600' : 'text-slate-500'}" role="status">
      <span
        class="h-1.5 w-1.5 shrink-0 rounded-full {studio.saveState === 'saving'
          ? 'animate-pulse bg-amber-400'
          : studio.saveState === 'error'
            ? 'bg-rose-500'
            : 'bg-emerald-500'}"
        aria-hidden="true"
      ></span>
      <span class="truncate">{saveText}</span>
    </div>
  </div>

  <div class="flex shrink-0 items-center gap-1.5">
    <Dropdown
      value={getLanguage()}
      options={languageOptions}
      onchange={value => studio.setLanguage(value as Language)}
      ariaLabel={t('Application language')}
      size="sm"
      class="hidden w-[112px] sm:block"
    />

    <button type="button" class="btn btn-ghost h-9 w-9 px-0 xl:w-auto xl:px-3" title={t('My projects')} aria-label={t('My projects')} onclick={() => studio.openDialog('projects')}>
      <Icon name="folder" size={17} />
      <span class="hidden xl:inline">{t('Projects')}</span>
    </button>

    <button type="button" class="btn btn-ghost h-9 w-9 px-0 md:w-auto md:px-3" title={t('New project')} aria-label={t('New project')} onclick={() => studio.openDialog('templates')}>
      <Icon name="plus" size={17} />
      <span class="hidden md:inline">{t('New')}</span>
    </button>

    <button type="button" class="btn btn-primary h-9 px-2.5 sm:px-3.5" title={t('Save project · Ctrl+S')} onclick={() => void studio.saveProjectFile()}>
      <Icon name="save" size={16} />
      <span class="hidden sm:inline">{t('Save')}</span>
    </button>

    <ActionMenu items={moreItems} ariaLabel={t('Project options')} icon="more" buttonClass="btn btn-ghost btn-icon" />
  </div>
</header>
