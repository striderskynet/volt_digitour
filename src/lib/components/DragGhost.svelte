<script lang="ts">
  import { dragState } from '../state/drag.svelte';
  import { studio } from '../state/studio.svelte';
  import { panelDropTarget } from '../domain/panels';
  import { t } from '../i18n.svelte';
  import Icon from './Icon.svelte';

  const hint = $derived.by(() => {
    if (!dragState.active) return '';
    if (studio.ui.mode === 'bom') return t('Invalid drop area');
    const el = document.getElementById(studio.ui.mode === 'panel' ? 'panel-svg' : 'schematic-svg');
    const rect = el?.getBoundingClientRect();
    if (!rect || dragState.x < rect.left || dragState.x > rect.right || dragState.y < rect.top || dragState.y > rect.bottom) {
      return t('Drag to add');
    }
    if (studio.ui.mode === 'schematic') return t('Release to add');
    const definition = studio.catalog.find(item => item.id === dragState.catalogId);
    const target = panelDropTarget(studio.project, studio.clientToWorld(dragState.x, dragState.y), { modules: definition?.modules ?? 0 });
    if (target?.area === 'board' && target.valid) return t('Drop onto the DIN rail');
    if (target?.area === 'reserve') return t('Drop into the unplaced items');
    return t('Invalid drop area');
  });

  const valid = $derived(hint === t('Release to add') || hint === t('Drop onto the DIN rail') || hint === t('Drop into the unplaced items'));
</script>

{#if dragState.active}
  <div
    class="pointer-events-none fixed z-[280] flex max-w-[250px] items-center gap-2.5 rounded-xl border bg-white/95 px-2.5 py-2 shadow-pop backdrop-blur-sm {valid ? 'border-blue-300' : 'border-slate-200'}"
    style="left: {dragState.x + 14}px; top: {dragState.y + 16}px;"
  >
    <span class="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg" style="color: {dragState.color}; background: {dragState.color}16;">
      <Icon name={dragState.icon} size={20} />
    </span>
    <span class="min-w-0">
      <span class="block truncate text-xs font-semibold text-slate-800">{dragState.name}</span>
      <span class="block truncate text-[10px] font-medium {valid ? 'text-blue-600' : 'text-slate-400'}">{hint}</span>
    </span>
  </div>
{/if}
