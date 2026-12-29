<script lang="ts">
  import { studio } from '../../state/studio.svelte';
  import { t } from '../../i18n.svelte';
  import { TEMPLATES } from '../../domain/templates';
  import type { TemplateId } from '../../types';
  import Dialog from '../Dialog.svelte';
  import Icon from '../Icon.svelte';

  let selected = $state<TemplateId>('blank');
  let name = $state('');
  let creating = $state(false);

  async function handleSubmit(event: SubmitEvent): Promise<void> {
    event.preventDefault();
    if (creating) return;
    creating = true;
    try {
      await studio.newProject(selected, name.trim() || undefined);
    } finally {
      creating = false;
    }
  }
</script>

<Dialog
  open={true}
  title={t('Create an installation')}
  eyebrow={t('New project')}
  size="lg"
  onclose={() => studio.closeDialog()}
>
  <form id="template-form" class="space-y-5" onsubmit={handleSubmit}>
    <p class="hint text-[13px]">
      {t('Choose a starting point. The example is a functional layout to complete, not an installation drawing.')}
    </p>

    <div class="grid gap-3 sm:grid-cols-2">
      {#each TEMPLATES as tpl (tpl.id)}
        <button
          type="button"
          class="flex items-start gap-3 rounded-2xl border p-4 text-left transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/40 {selected === tpl.id
            ? 'border-blue-500 bg-blue-50/60 ring-2 ring-blue-500/15'
            : 'border-slate-200 bg-white hover:border-slate-300 hover:bg-slate-50'}"
          aria-pressed={selected === tpl.id}
          onclick={() => (selected = tpl.id)}
        >
          <span
            class="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl {selected === tpl.id
              ? 'bg-blue-600 text-white'
              : 'bg-slate-100 text-slate-500'}"
          >
            <Icon name={tpl.icon} size={22} />
          </span>
          <span class="min-w-0 flex-1">
            <span class="flex items-center gap-2 text-[13px] font-semibold text-slate-900">
              <span class="min-w-0 flex-1">{t(tpl.title)}</span>
              {#if selected === tpl.id}
                <span class="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-blue-600 text-white">
                  <Icon name="check" size={12} strokeWidth={2.4} />
                </span>
              {/if}
            </span>
            <span class="mt-1 block text-xs leading-relaxed text-slate-500">{t(tpl.description)}</span>
          </span>
        </button>
      {/each}
    </div>

    <div class="space-y-1.5">
      <label for="template-project-name" class="field-label">{t('Project name')}</label>
      <input
        id="template-project-name"
        class="input"
        type="text"
        bind:value={name}
        maxlength="120"
        placeholder={t('My installation')}
        autocomplete="off"
      />
      <p class="hint">
        {t('You can recover the current project with Undo. To keep a durable copy, save it before starting.')}
      </p>
    </div>
  </form>

  {#snippet footer()}
    <button type="button" class="btn btn-secondary" disabled={creating} onclick={() => studio.closeDialog()}>
      {t('Cancel')}
    </button>
    <button type="submit" form="template-form" class="btn btn-primary" disabled={creating}>
      {#if creating}
        <span class="h-3.5 w-3.5 animate-spin rounded-full border-2 border-white/40 border-t-white" aria-hidden="true"></span>
      {/if}
      {creating ? t('Creating…') : t('Create project')}
    </button>
  {/snippet}
</Dialog>
