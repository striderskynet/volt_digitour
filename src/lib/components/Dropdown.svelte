<script lang="ts">
  import { tick } from 'svelte';
  import Icon from './Icon.svelte';
  import { portal } from './portal';

  type OptionValue = string | number;

  interface Option {
    value: OptionValue;
    label: string;
    icon?: string;
    disabled?: boolean;
  }

  let {
    value = $bindable(),
    options,
    onchange,
    ariaLabel,
    id,
    class: className = '',
    buttonClass = '',
    size = 'md',
    disabled = false,
    placeholder = ''
  }: {
    value: OptionValue;
    options: Option[];
    onchange?: (value: OptionValue) => void;
    ariaLabel?: string;
    id?: string;
    class?: string;
    buttonClass?: string;
    size?: 'xs' | 'sm' | 'md';
    disabled?: boolean;
    placeholder?: string;
  } = $props();

  const uidBase = $props.id();
  const menuId = `${uidBase}-listbox`;
  const triggerId = $derived(id || `${uidBase}-trigger`);

  let open = $state(false);
  let activeIndex = $state(-1);
  let triggerEl: HTMLButtonElement | undefined = $state();
  let menuEl: HTMLUListElement | undefined = $state();
  let menuStyle = $state('');
  let typeBuffer = '';
  let typeTimer: ReturnType<typeof setTimeout> | undefined;

  const selected = $derived(options.find(option => option.value === value) ?? null);
  const enabledIndexes = $derived(options.map((option, index) => (option.disabled ? -1 : index)).filter(index => index >= 0));

  const sizeClass = $derived(
    size === 'xs'
      ? 'h-7 rounded-md px-2 text-[11px]'
      : size === 'sm'
        ? 'h-8 rounded-lg px-2.5 text-xs'
        : 'h-9 rounded-lg px-3 text-[13px]'
  );

  function positionMenu(): void {
    if (!triggerEl) return;
    const rect = triggerEl.getBoundingClientRect();
    const desired = Math.min(300, Math.max(44, options.length * 36 + 12));
    const below = window.innerHeight - rect.bottom - 12;
    const above = rect.top - 12;
    const openUp = below < Math.min(desired, 160) && above > below;
    const width = Math.min(Math.max(rect.width, 190), window.innerWidth - 16);
    const left = Math.max(8, Math.min(rect.left, window.innerWidth - width - 8));
    menuStyle = openUp
      ? `left:${left}px;bottom:${window.innerHeight - rect.top + 6}px;width:${width}px;max-height:${Math.min(300, Math.max(120, above))}px;`
      : `left:${left}px;top:${rect.bottom + 6}px;width:${width}px;max-height:${Math.min(300, Math.max(120, below))}px;`;
  }

  function scrollActiveIntoView(): void {
    void tick().then(() => {
      menuEl?.querySelector<HTMLElement>(`[data-index="${activeIndex}"]`)?.scrollIntoView({ block: 'nearest' });
    });
  }

  function openMenu(direction: 1 | -1 = 1): void {
    if (disabled || open) return;
    open = true;
    const current = options.findIndex(option => option.value === value && !option.disabled);
    if (current >= 0) activeIndex = current;
    else activeIndex = direction > 0 ? (enabledIndexes[0] ?? -1) : (enabledIndexes[enabledIndexes.length - 1] ?? -1);
    void tick().then(() => {
      positionMenu();
      scrollActiveIntoView();
    });
  }

  function closeMenu(returnFocus = false): void {
    if (!open) return;
    open = false;
    activeIndex = -1;
    typeBuffer = '';
    if (returnFocus) triggerEl?.focus();
  }

  function toggle(): void {
    if (disabled) return;
    if (open) closeMenu();
    else openMenu();
  }

  function choose(option: Option): void {
    if (option.disabled) return;
    const changed = option.value !== value;
    value = option.value;
    closeMenu(true);
    if (changed) onchange?.(option.value);
  }

  function isSelected(option: Option): boolean {
    return option.value === value;
  }

  function moveActive(direction: 1 | -1): void {
    if (!enabledIndexes.length) return;
    const position = enabledIndexes.indexOf(activeIndex);
    let next: number;
    if (position < 0) next = direction > 0 ? 0 : enabledIndexes.length - 1;
    else next = (position + direction + enabledIndexes.length) % enabledIndexes.length;
    activeIndex = enabledIndexes[next];
    scrollActiveIntoView();
  }

  function onTriggerKeydown(event: KeyboardEvent): void {
    if (disabled) return;
    const key = event.key;
    if (key === 'ArrowDown' || key === 'ArrowUp') {
      event.preventDefault();
      if (!open) {
        openMenu(key === 'ArrowDown' ? 1 : -1);
        return;
      }
      if (key === 'ArrowDown') moveActive(1);
      else moveActive(-1);
      return;
    }
    if (key === 'Home' || key === 'End') {
      if (!open) return;
      event.preventDefault();
      activeIndex = key === 'Home' ? (enabledIndexes[0] ?? -1) : (enabledIndexes[enabledIndexes.length - 1] ?? -1);
      scrollActiveIntoView();
      return;
    }
    if (key === 'Enter' || key === ' ') {
      event.preventDefault();
      if (!open) {
        openMenu();
        return;
      }
      const option = options[activeIndex];
      if (option) choose(option);
      return;
    }
    if (key === 'Escape') {
      if (open) {
        event.preventDefault();
        event.stopPropagation();
        closeMenu(true);
      }
      return;
    }
    if (key === 'Tab') {
      closeMenu();
      return;
    }
    if (key.length === 1 && !event.ctrlKey && !event.metaKey && !event.altKey) {
      event.preventDefault();
      typeBuffer += key.toLowerCase();
      if (typeTimer) clearTimeout(typeTimer);
      typeTimer = setTimeout(() => (typeBuffer = ''), 600);
      if (!open) openMenu();
      const start = open ? Math.max(activeIndex, -1) : -1;
      for (let step = 1; step <= options.length; step++) {
        const index = (start + step + options.length) % options.length;
        const option = options[index];
        if (!option.disabled && option.label.toLowerCase().startsWith(typeBuffer)) {
          activeIndex = index;
          scrollActiveIntoView();
          break;
        }
      }
    }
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

<div class="relative min-w-0 {className}">
  <button
    bind:this={triggerEl}
    id={triggerId}
    type="button"
    role="combobox"
    class="flex w-full items-center justify-between gap-2 border border-slate-200 bg-white text-left font-medium text-slate-700 shadow-xs transition hover:border-slate-300 hover:bg-slate-50 focus:border-blue-400 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/20 disabled:cursor-not-allowed disabled:bg-slate-50 disabled:text-slate-400 {sizeClass} {buttonClass}"
    aria-haspopup="listbox"
    aria-expanded={open}
    aria-controls={menuId}
    aria-activedescendant={open && activeIndex >= 0 ? `${uidBase}-option-${activeIndex}` : undefined}
    aria-label={ariaLabel}
    {disabled}
    onclick={toggle}
    onkeydown={onTriggerKeydown}
  >
    <span class="min-w-0 flex-1 truncate {selected ? '' : 'text-slate-400'}">{selected?.label ?? placeholder}</span>
    <svg
      width="14"
      height="14"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      stroke-width="2"
      stroke-linecap="round"
      stroke-linejoin="round"
      class="shrink-0 text-slate-400 transition-transform duration-150 {open ? 'rotate-180' : ''}"
      aria-hidden="true"
    >
      <path d="m6 9 6 6 6-6" />
    </svg>
  </button>

  {#if open}
    <ul
      bind:this={menuEl}
      id={menuId}
      role="listbox"
      aria-labelledby={triggerId}
      class="scrollbar-thin fixed z-[250] animate-fade-in overflow-y-auto rounded-xl border border-slate-200 bg-white p-1.5 text-[13px] text-slate-700 shadow-pop"
      style={menuStyle}
      {@attach portal}
    >
      {#each options as option, index (option.value)}
        <li role="none">
          <button
            id="{uidBase}-option-{index}"
            type="button"
            role="option"
            tabindex="-1"
            data-index={index}
            aria-selected={isSelected(option)}
            aria-disabled={option.disabled || undefined}
            disabled={option.disabled}
            class="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left transition-colors {activeIndex === index ? 'bg-blue-50 text-blue-700' : ''} {isSelected(option) ? 'font-semibold text-slate-900' : ''} {option.disabled ? 'cursor-not-allowed opacity-40' : 'cursor-pointer'}"
            onmousedown={event => event.preventDefault()}
            onclick={() => choose(option)}
            onmousemove={() => {
              if (!option.disabled) activeIndex = index;
            }}
          >
            {#if option.icon}
              <Icon name={option.icon} size={15} class={isSelected(option) ? 'text-blue-600' : 'text-slate-400'} />
            {/if}
            <span class="min-w-0 flex-1 truncate">{option.label}</span>
            {#if isSelected(option)}
              <Icon name="check" size={14} class="text-blue-600" />
            {/if}
          </button>
        </li>
      {/each}
    </ul>
  {/if}
</div>
