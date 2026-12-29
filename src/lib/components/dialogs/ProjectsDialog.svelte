<script lang="ts">
  import { onMount } from 'svelte';
  import { studio } from '../../state/studio.svelte';
  import { getLanguage, t } from '../../i18n.svelte';
  import { formatDate } from '../../utils';
  import Dialog from '../Dialog.svelte';
  import Icon from '../Icon.svelte';

  let confirming = $state<string | null>(null);
  let busy = $state<string | null>(null);
  let fileInput: HTMLInputElement | undefined = $state();

  onMount(() => {
    void studio.refreshProjects();
  });

  function openTemplates(): void {
    studio.closeDialog();
    studio.openDialog('templates');
  }

  async function openProject(id: string): Promise<void> {
    if (busy) return;
    busy = id;
    try {
      await studio.openProject(id);
    } finally {
      busy = null;
    }
  }

  async function duplicateProject(id: string): Promise<void> {
    if (busy) return;
    busy = id;
    try {
      await studio.duplicateProject(id);
    } finally {
      busy = null;
    }
  }

  async function deleteProject(id: string): Promise<void> {
    if (busy) return;
    busy = id;
    try {
      await studio.deleteProject(id);
    } finally {
      confirming = null;
      busy = null;
    }
  }

  async function importFile(event: Event & { currentTarget: HTMLInputElement }): Promise<void> {
    const input = event.currentTarget;
    const file = input.files?.[0];
    if (!file) return;
    try {
      await studio.openProjectFile(file);
    } finally {
      input.value = '';
    }
  }
</script>

<Dialog open={true} title={t('My projects')} eyebrow={t('Projects')} size="lg" onclose={() => studio.closeDialog()}>
  <div class="space-y-4">
    <div class="flex flex-wrap items-start justify-between gap-3">
      <p class="hint max-w-xl text-[13px]">
        {t('Your projects are stored in this browser (IndexedDB). Export a JSON file to back them up or move them.')}
      </p>
      <div class="flex shrink-0 flex-wrap items-center gap-2">
        <button type="button" class="btn btn-secondary btn-sm" onclick={openTemplates}>
          <Icon name="plus" size={15} />
          {t('New project')}
        </button>
        <button type="button" class="btn btn-secondary btn-sm" onclick={() => fileInput?.click()}>
          <Icon name="upload" size={15} />
          {t('Import JSON')}
        </button>
        <input
          bind:this={fileInput}
          type="file"
          accept=".json,application/json"
          class="hidden"
          tabindex="-1"
          aria-hidden="true"
          onchange={importFile}
        />
      </div>
    </div>

    {#if !studio.projects.length}
      <div class="flex flex-col items-center gap-2 rounded-2xl border border-dashed border-slate-200 bg-slate-50/60 px-4 py-10 text-center">
        <span class="flex h-11 w-11 items-center justify-center rounded-xl bg-white text-slate-400 shadow-xs ring-1 ring-slate-200/70">
          <Icon name="folder" size={22} />
        </span>
        <strong class="text-[13px] font-semibold text-slate-700">{t('No saved projects yet')}</strong>
        <p class="hint max-w-sm">{t('No projects yet. Create one or import a JSON file.')}</p>
      </div>
    {:else}
      <ul class="space-y-2.5">
        {#each studio.projects as p (p.id)}
          <li class="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-xs">
            <div class="flex flex-wrap items-start justify-between gap-3">
              <div class="min-w-0 flex-1">
                <div class="flex flex-wrap items-center gap-2">
                  <h3 class="min-w-0 truncate text-[14px] font-semibold text-slate-900">{p.name}</h3>
                  {#if p.id === studio.project.id}
                    <span class="shrink-0 rounded-full bg-blue-50 px-2 py-0.5 text-[10px] font-semibold text-blue-700 ring-1 ring-blue-200">
                      {t('Current project')}
                    </span>
                  {/if}
                </div>
                <p class="mt-1 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[11px] text-slate-500">
                  <span>{formatDate(p.modifiedAt, getLanguage())}</span>
                  <span aria-hidden="true">·</span>
                  <span>{p.nodeCount} {t('components')}</span>
                  <span aria-hidden="true">·</span>
                  <span>{p.edgeCount} {t('connections')}</span>
                  <span aria-hidden="true">·</span>
                  <span>{p.boards} {p.boards === 1 ? t('board') : t('boards')}</span>
                </p>
              </div>
              <div class="flex shrink-0 flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  class="btn btn-secondary btn-sm"
                  disabled={p.id === studio.project.id || busy !== null}
                  onclick={() => void openProject(p.id)}
                >
                  <Icon name="folder" size={14} />
                  {t('Open')}
                </button>
                <button
                  type="button"
                  class="btn btn-secondary btn-sm"
                  disabled={busy !== null}
                  onclick={() => void duplicateProject(p.id)}
                >
                  <Icon name="copy" size={14} />
                  {t('Duplicate')}
                </button>
                <button
                  type="button"
                  class="btn btn-ghost btn-sm text-rose-600 hover:bg-rose-50 hover:text-rose-700"
                  disabled={busy !== null}
                  aria-expanded={confirming === p.id}
                  onclick={() => (confirming = confirming === p.id ? null : p.id)}
                >
                  <Icon name="trash" size={14} />
                  {t('Delete')}
                </button>
              </div>
            </div>

            {#if confirming === p.id}
              <div class="mt-3 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-rose-200 bg-rose-50/70 px-3 py-2.5" role="alert">
                <p class="text-xs text-rose-800">
                  <strong class="font-semibold">{t('Delete this project?')}</strong>
                  {t('This action cannot be undone.')}
                </p>
                <div class="flex items-center gap-1.5">
                  <button type="button" class="btn btn-secondary btn-sm bg-white" disabled={busy !== null} onclick={() => (confirming = null)}>
                    {t('Cancel')}
                  </button>
                  <button type="button" class="btn btn-danger btn-sm" disabled={busy !== null} onclick={() => void deleteProject(p.id)}>
                    {t('Confirm')}
                  </button>
                </div>
              </div>
            {/if}
          </li>
        {/each}
      </ul>
    {/if}
  </div>
</Dialog>
