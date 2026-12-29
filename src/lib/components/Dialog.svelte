<script lang="ts">
  import type { Snippet } from 'svelte';
  import Icon from './Icon.svelte';
  import { t } from '../i18n.svelte';

  let {
    open = $bindable(false),
    title,
    eyebrow = '',
    size = 'md',
    onclose,
    children,
    footer
  }: {
    open: boolean;
    title: string;
    eyebrow?: string;
    size?: 'sm' | 'md' | 'lg' | 'xl' | 'full';
    onclose?: () => void;
    children?: Snippet;
    footer?: Snippet;
  } = $props();

  let dialogEl: HTMLDialogElement | undefined = $state();

  const sizeClass = $derived(
    size === 'sm'
      ? 'max-w-md'
      : size === 'lg'
        ? 'max-w-4xl'
        : size === 'xl'
          ? 'max-w-6xl'
          : size === 'full'
            ? 'max-w-[1440px]'
            : 'max-w-2xl'
  );

 $effect(() => {
    if (!dialogEl) return;
    if (open) {
      if (!dialogEl.open) dialogEl.showModal();
    } else if (dialogEl.open) {
      dialogEl.close();
    }
  });

  function requestClose(): void {
    if (dialogEl?.open) dialogEl.close();
    else open = false;
  }

  function handleCancel(event: Event): void {
    event.preventDefault();
    requestClose();
  }

  function handleNativeClose(): void {
    if (open) open = false;
    onclose?.();
  }

  function handleBackdrop(event: MouseEvent): void {
    if (event.target === dialogEl) requestClose();
  }
</script>

<dialog
  bind:this={dialogEl}
  class="m-auto w-[calc(100vw-1.5rem)] {sizeClass} overflow-hidden rounded-2xl border border-slate-200 bg-white p-0 text-slate-900 shadow-2xl backdrop:bg-slate-900/50"
  aria-labelledby="dialog-title"
  oncancel={handleCancel}
  onclose={handleNativeClose}
  onclick={handleBackdrop}
>
  {#if open}
    <div class="flex max-h-[calc(100dvh-1.5rem)] flex-col">
      <header class="flex shrink-0 items-start justify-between gap-4 border-b border-slate-100 px-5 py-4 sm:px-6">
        <div class="min-w-0">
          {#if eyebrow}
            <p class="mb-1 text-[10px] font-bold uppercase tracking-[0.14em] text-blue-600">{eyebrow}</p>
          {/if}
          <h2 id="dialog-title" class="truncate text-[17px] font-semibold tracking-tight text-slate-900">{title}</h2>
        </div>
        <button type="button" class="btn btn-ghost btn-icon btn-sm -mr-1 -mt-1" aria-label={t('Close')} onclick={requestClose}>
          <Icon name="close" size={18} />
        </button>
      </header>

      <div class="scrollbar-thin min-h-0 flex-1 overflow-y-auto px-5 py-5 sm:px-6">
        {@render children?.()}
      </div>

      {#if footer}
        <footer class="flex shrink-0 flex-wrap items-center justify-end gap-2 border-t border-slate-100 bg-slate-50/70 px-5 py-4 sm:px-6">
          {@render footer()}
        </footer>
      {/if}
    </div>
  {/if}
</dialog>
