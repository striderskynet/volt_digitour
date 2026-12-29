<script lang="ts">
  import { tick } from 'svelte';
  import Icon from './Icon.svelte';
  import { portal } from './portal';

  interface MenuItem {
    id: string;
    label: string;
    icon?: string;
    onSelect: () => void;
    danger?: boolean;
    disabled?: boolean;
    separatorBefore?: boolean;
    shortcut?: string;
  }

  let {
    items,
    ariaLabel,
    icon = 'more',
    label = '',
    align = 'right',
    buttonClass = 'btn btn-ghost btn-icon',
    menuWidth = 264
  }: {
    items: MenuItem[];
    ariaLabel: string;
    icon?: string;
    label?: string;
    align?: 'left' | 'right';
    buttonClass?: string;
    menuWidth?: number;
  } = $props();

  const uidBase = $props.id();
  const menuId = `${uidBase}-menu`;
  let open = $state(false);
  let triggerEl: HTMLButtonElement | undefined = $state();
  let menuEl: HTMLDivElement | undefined = $state();
  let menuStyle = $state('');

  const enabledIndexes = $derived(items.map((item, index) => (item.disabled ? -1 : index)).filter(index => index >= 0));

  function positionMenu(): void {
    if (!triggerEl) return;
    const rect = triggerEl.getBoundingClientRect();
    const width = Math.min(menuWidth, window.innerWidth - 16);
    const rawLeft = align === 'right' ? rect.right - width : rect.left;
    const left = Math.max(8, Math.min(rawLeft, window.innerWidth - width - 8));
    const estimated = items.reduce((sum, item) => sum + (item.separatorBefore ? 9 : 0) + 38, 0) + 12;
    const below = window.innerHeight - rect.bottom - 12;
    const above = rect.top - 12;
    const openUp = below < Math.min(estimated, 200) && above > below;
    menuStyle = openUp
      ? `left:${left}px;bottom:${window.innerHeight - rect.top + 6}px;width:${width}px;max-height:${Math.min(420, Math.max(120, above))}px;`
      : `left:${left}px;top:${rect.bottom + 6}px;width:${width}px;max-height:${Math.min(420, Math.max(120, below))}px;`;
  }

  function focusItem(index: number): void {
    void tick().then(() => menuEl?.querySelector<HTMLButtonElement>(`[data-menu-index="${index}"]`)?.focus());
  }

  function openMenu(): void {
    if (open) return;
    open = true;
    void tick().then(() => {
      positionMenu();
      if (enabledIndexes.length) focusItem(enabledIndexes[0]);
    });
  }

  function closeMenu(returnFocus = false): void {
    if (!open) return;
    open = false;
    if (returnFocus) triggerEl?.focus();
  }

  function toggle(): void {
    if (open) closeMenu();
    else openMenu();
  }

  function select(item: MenuItem): void {
    if (item.disabled) return;
    closeMenu(true);
    item.onSelect();
  }

  function onTriggerKeydown(event: KeyboardEvent): void {
    if (['ArrowDown', 'ArrowUp'].includes(event.key)) {
      event.preventDefault();
      openMenu();
    }
  }

  function onMenuKeydown(event: KeyboardEvent): void {
    const focusedIndex = document.activeElement?.getAttribute('data-menu-index');
    const current = enabledIndexes.indexOf(focusedIndex ? Number(focusedIndex) : -1);
    if (event.key === 'Escape') {
      event.preventDefault();
      closeMenu(true);
      return;
    }
    if (event.key === 'Tab') {
      closeMenu();
      return;
    }
    if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) return;
    event.preventDefault();
    if (!enabledIndexes.length) return;
    let next: number;
    if (event.key === 'Home') next = 0;
    else if (event.key === 'End') next = enabledIndexes.length - 1;
    else if (current < 0) next = event.key === 'ArrowDown' ? 0 : enabledIndexes.length - 1;
    else next = (current + (event.key === 'ArrowDown' ? 1 : -1) + enabledIndexes.length) % enabledIndexes.length;
    focusItem(enabledIndexes[next]);
  }

  $effect(() => {
    if (!open) return;
    const onOutside = (event: PointerEvent) => {
      const target = event.target as Node | null;
      if (target && (triggerEl?.contains(target) || menuEl?.contains(target))) return;
      closeMenu();
    };
    const reposition = () => positionMenu();
    document.addEventListener('pointerdown', onOutside, true);
    window.addEventListener('resize', reposition);
    window.addEventListener('scroll', reposition, true);
    return () => {
      document.removeEventListener('pointerdown', onOutside, true);
      window.removeEventListener('resize', reposition);
      window.removeEventListener('scroll', reposition, true);
    };
  });
</script>

<button
  bind:this={triggerEl}
  type="button"
  class={buttonClass}
  aria-label={ariaLabel}
  aria-haspopup="menu"
  aria-expanded={open}
  aria-controls={menuId}
  onclick={toggle}
  onkeydown={onTriggerKeydown}
>
  {#if label}<span>{label}</span>{/if}
  <Icon name={icon} size={label ? 17 : 19} />
</button>

{#if open}
  <div
    bind:this={menuEl}
    id={menuId}
    role="menu"
    aria-label={ariaLabel}
    tabindex="-1"
    class="scrollbar-thin fixed z-[260] animate-fade-up overflow-y-auto rounded-xl border border-slate-200 bg-white p-1.5 text-[13px] text-slate-700 shadow-pop"
    style={menuStyle}
    {@attach portal}
    onkeydown={onMenuKeydown}
  >
    {#each items as item, index (item.id)}
      {#if item.separatorBefore}
        <div role="separator" class="my-1.5 h-px bg-slate-100"></div>
      {/if}
      <button
        type="button"
        role="menuitem"
        tabindex="-1"
        data-menu-index={index}
        disabled={item.disabled}
        class="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left transition-colors focus:outline-none disabled:cursor-not-allowed disabled:opacity-40 {item.danger ? 'text-rose-600 hover:bg-rose-50 focus:bg-rose-50' : 'text-slate-700 hover:bg-slate-100 focus:bg-slate-100'}"
        onclick={() => select(item)}
      >
        {#if item.icon}
          <Icon name={item.icon} size={16} class={item.danger ? 'text-rose-500' : 'text-slate-400'} />
        {/if}
        <span class="min-w-0 flex-1">{item.label}</span>
        {#if item.shortcut}
          <kbd class="rounded border border-slate-200 bg-slate-50 px-1.5 py-0.5 font-sans text-[10px] font-medium text-slate-400">{item.shortcut}</kbd>
        {/if}
      </button>
    {/each}
  </div>
{/if}
