<script lang="ts">
  import { tick } from 'svelte';
  import { studio } from '../../state/studio.svelte';
  import { locale, t } from '../../i18n.svelte';
  import { buildExportSvg } from '../../export';
  import { track } from '../../analytics';
  import Dialog from '../Dialog.svelte';
  import Dropdown from '../Dropdown.svelte';
  import Icon from '../Icon.svelte';
  import { portal } from '../portal';

  type Scope = 'both' | 'panel' | 'schematic';
  type Orientation = 'landscape' | 'portrait';
  type PageKind = 'panel' | 'schematic';

  interface PrintPage {
    kind: PageKind;
    title: string;
    description: string;
    svg: string;
  }

  let scope = $state<Scope>('both');
  let orientation = $state<Orientation>('landscape');

  const multipleBoards = $derived(studio.project.additionalBoards.length > 0);

  const scopeOptions = $derived([
    { value: 'both', label: t(multipleBoards ? 'Panels + diagram · 2 pages' : 'Panel + diagram · 2 pages') },
    { value: 'panel', label: t(multipleBoards ? 'Panels only · 1 page' : 'Panel only · 1 page') },
    { value: 'schematic', label: t('Diagram only · 1 page') }
  ]);

  const orientationOptions = $derived([
    { value: 'landscape', label: t('Landscape') },
    { value: 'portrait', label: t('Portrait') }
  ]);

  const pages: PrintPage[] = $derived.by(() => {
    const kinds: PageKind[] = scope === 'both' ? ['panel', 'schematic'] : [scope];
    return kinds.map(kind => ({
      kind,
      title: kind === 'panel' ? t(multipleBoards ? 'Electrical panels' : 'Electrical panel') : t('Installation diagram'),
      description:
        kind === 'panel'
          ? t(multipleBoards ? 'All electrical panels on one A4 page' : 'Device placement on the rails')
          : t('Functional installation diagram'),
      svg: buildExportSvg(studio.project, kind)
    }));
  });

  const dateLabel = $derived(new Date().toLocaleDateString(locale(), { year: 'numeric', month: '2-digit', day: '2-digit' }));
  const orientationLabel = $derived(t(orientation === 'portrait' ? 'Portrait' : 'Landscape'));
  const projectName = $derived(studio.project.name || t('Untitled project'));

  async function printPages(): Promise<void> {
    await tick();
    track('volt_printed', { scope, orientation });
    window.print();
  }

  /** Menus belong inside the open dialog, but print pages must be direct children of <body>. */
  function printPagesPortal(node: HTMLElement) {
    const detach = portal(node);
    document.body.append(node);
    return detach;
  }
</script>

<svelte:head>
  <style>{`@page { size: A4 ${orientation}; margin: 10mm; }`}</style>
</svelte:head>

<Dialog open={true} title={t('A4 printing')} eyebrow={t('Print / PDF')} size="xl" onclose={() => studio.closeDialog()}>
  <div class="space-y-5">
    <div class="grid gap-3 sm:grid-cols-2">
      <div>
        <span class="field-label">{t('Pages to print')}</span>
        <Dropdown
          value={scope}
          options={scopeOptions}
          onchange={value => (scope = String(value) as Scope)}
          ariaLabel={t('Pages to print')}
        />
      </div>
      <div>
        <span class="field-label">{t('Paper orientation')}</span>
        <Dropdown
          value={orientation}
          options={orientationOptions}
          onchange={value => (orientation = String(value) as Orientation)}
          ariaLabel={t('Paper orientation')}
        />
      </div>
    </div>

    <div>
      <h3 class="section-title">{t('Page preview')}</h3>
      <div
        class="print-preview-grid grid gap-4 rounded-2xl border border-slate-200/80 bg-slate-100/70 p-3 sm:p-4 {pages.length > 1
          ? 'sm:grid-cols-2'
          : orientation === 'portrait'
            ? 'mx-auto max-w-sm grid-cols-1'
            : 'mx-auto max-w-2xl grid-cols-1'}"
      >
        {#each pages as page, index (page.kind)}
          <section
            class="a4-page a4-{orientation} flex w-full flex-col overflow-hidden rounded-lg border border-slate-300 bg-white text-slate-800 shadow-sm {orientation === 'portrait'
              ? 'aspect-[210/297]'
              : 'aspect-[297/210]'} p-3 sm:p-4"
            aria-label={page.title}
          >
            <header class="a4-header flex shrink-0 items-start justify-between gap-3 border-b border-slate-200 pb-2">
              <div class="a4-heading min-w-0">
                <div class="a4-document-type text-[9px] font-bold uppercase tracking-[0.12em] text-blue-600 sm:text-[10px]">
                  {page.title}
                </div>
                <h2 class="mt-0.5 truncate text-xs font-semibold text-slate-900 sm:text-sm">{projectName}</h2>
                <p class="mt-0.5 truncate text-[9px] text-slate-500 sm:text-[10px]">{page.description}</p>
              </div>
              <div class="a4-brand shrink-0 text-right text-[9px] leading-snug text-slate-500 sm:text-[10px]">
                <strong class="block text-[10px] font-bold text-slate-900 sm:text-[11px]">Volt Studio</strong>
                <span class="block">{dateLabel}</span>
                <span class="block">A4 · {orientationLabel}</span>
              </div>
            </header>
            <div class="a4-drawing flex min-h-0 flex-1 items-center justify-center overflow-hidden py-2 [&>svg]:block [&>svg]:h-full [&>svg]:w-full">
              {@html page.svg}
            </div>
            <footer class="a4-footer flex shrink-0 items-center justify-between gap-3 border-t border-slate-200 pt-2 text-[9px] text-slate-500 sm:text-[10px]">
              <span>{t('Working document')}</span>
              <span>{t('Page {page} of {total}', { page: index + 1, total: pages.length })}</span>
            </footer>
          </section>
        {/each}
      </div>

      <div class="mt-3 space-y-1.5">
        <p class="hint flex items-start gap-1.5">
          <Icon name="print" size={14} class="mt-0.5 shrink-0" />
          {t('The drawing is automatically fitted to each A4 page.')}
        </p>
        <p class="hint flex items-start gap-1.5">
          <Icon name="help" size={14} class="mt-0.5 shrink-0" />
          {t('In the print dialog, select A4 and 100% scale. Turn off browser headers and footers to keep this layout.')}
        </p>
        <p class="hint flex items-start gap-1.5">
          <Icon name="download" size={14} class="mt-0.5 shrink-0" />
          {t('To create a PDF, choose “Save as PDF” in the print dialog.')}
        </p>
      </div>
    </div>
  </div>

  {#snippet footer()}
    <button type="button" class="btn btn-secondary" onclick={() => studio.closeDialog()}>{t('Close')}</button>
    <button type="button" class="btn btn-primary" onclick={() => void printPages()}>
      <Icon name="print" size={15} />
      {t('Print / PDF')}
    </button>
  {/snippet}
</Dialog>

<div class="print-pages print-only" {@attach printPagesPortal}>
  {#each pages as page, index (page.kind)}
    <section class="a4-page a4-{orientation}" aria-label={page.title}>
      <header class="a4-header">
        <div class="a4-heading">
          <div class="a4-document-type">{page.title}</div>
          <h2>{projectName}</h2>
          <p>{page.description}</p>
        </div>
        <div class="a4-brand">
          <strong>Volt Studio</strong>
          <span>{dateLabel}</span>
          <span>A4 · {orientationLabel}</span>
        </div>
      </header>
      <div class="a4-drawing">{@html page.svg}</div>
      <footer class="a4-footer">
        <span>{t('Working document')}</span>
        <span>{t('Page {page} of {total}', { page: index + 1, total: pages.length })}</span>
      </footer>
    </section>
  {/each}
</div>
