<script lang="ts">
  import { studio } from '../state/studio.svelte';
  import { t } from '../i18n.svelte';
  import Icon from './Icon.svelte';

  const iconFor = (type: string) => (type === 'error' ? 'close' : type === 'success' ? 'check' : 'help');
</script>

<div class="pointer-events-none fixed inset-x-0 bottom-6 z-[300] flex flex-col items-center gap-2 px-4" aria-live="polite" aria-atomic="false">
  {#each studio.toasts as toast (toast.id)}
    <div
      class="pointer-events-auto flex max-w-[min(560px,calc(100vw-2rem))] animate-fade-up items-start gap-2.5 rounded-xl border px-3.5 py-3 text-[13px] font-medium shadow-pop {toast.type === 'error'
        ? 'border-rose-700/30 bg-rose-700 text-white'
        : toast.type === 'success'
          ? 'border-slate-800 bg-slate-900 text-white'
          : 'border-slate-700 bg-slate-800 text-white'}"
      role={toast.type === 'error' ? 'alert' : 'status'}
    >
      <span class="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full {toast.type === 'error' ? 'bg-white/15' : 'bg-white/10'}">
        <Icon name={iconFor(toast.type)} size={13} strokeWidth={2.2} />
      </span>
      <span class="min-w-0 flex-1 break-words leading-relaxed">{toast.message}</span>
      <button
        type="button"
        class="-mr-1 -mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-white/60 transition hover:bg-white/10 hover:text-white"
        aria-label={t('Close')}
        onclick={() => studio.dismissToast(toast.id)}
      >
        <Icon name="close" size={14} />
      </button>
    </div>
  {/each}
</div>
