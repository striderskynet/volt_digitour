<script lang="ts">
  import { studio } from '../state/studio.svelte';
  import { locale, t } from '../i18n.svelte';
  import { categoryColor, definitionOf } from '../domain/catalog';
  import { quantityOf } from '../domain/devices';
  import { wireKindOptions } from '../domain/kinds';
  import { mountedBoardId } from '../domain/panels';
  import { MAX_BOARDS } from '../domain/templates';
  import Dropdown from './Dropdown.svelte';
  import Icon from './Icon.svelte';
  import Field from './inspector/Field.svelte';
  import EdgeInspector from './inspector/EdgeInspector.svelte';
  import NodeInspector from './inspector/NodeInspector.svelte';

  let revision = $state(0);
  function apply(ok: boolean): boolean {
    // Rejected edits usually happen in a dropdown that keeps its local value; rebuilding the keyed body shows the stored value again.
    if (!ok) revision += 1;
    return ok;
  }

  const selectedNodes = $derived(studio.selectedNodes);
  const selectedEdge = $derived(studio.selectedEdge);
  const selectedZone = $derived(studio.selectedZone);
  const singleNode = $derived(selectedNodes.length === 1 ? selectedNodes[0] : null);

  const title = $derived.by(() => {
    if (selectedEdge) return t('Connection');
    if (selectedZone) return t('Zone');
    if (selectedNodes.length > 1) return `${selectedNodes.length} ${t('items')}`;
    if (singleNode) return singleNode.type === '__note' ? t('Note') : t('Properties');
    return t('Overview');
  });

  const activeBoard = $derived(studio.activeBoard);
  const boards = $derived(studio.allBoards);
  const boardOptions = $derived(boards.map(board => ({ value: board.id, label: board.name })));
  const columnOptions = $derived(
    [...new Set([activeBoard.columns, 2, 7, 9, 12, 13, 18, 24, 36, 54, 72])]
      .sort((a, b) => a - b)
      .map(value => ({ value, label: String(value) }))
  );
  const rowIndexes = $derived(Array.from({ length: activeBoard.rows }, (_, index) => index));
  const wireChoiceOptions = $derived([
    { value: 'auto', label: t('Automatic based on ports') },
    ...wireKindOptions()
  ]);

  const componentCount = $derived(
    studio.project.nodes.filter(node => node.type !== '__note').reduce((sum, node) => sum + quantityOf(node), 0)
  );
  const boardUsed = $derived(
    studio.project.nodes
      .filter(node => node.type !== '__note' && mountedBoardId(studio.project, node) === activeBoard.id)
      .reduce((sum, node) => sum + node.modules, 0)
  );
  const boardCapacity = $derived(activeBoard.rows * activeBoard.columns);
  const boardPercent = $derived(boardCapacity > 0 ? Math.min(100, Math.max(0, (boardUsed / boardCapacity) * 100)) : 0);
  const boardFree = $derived(Math.max(0, boardCapacity - boardUsed));

  const elementRows = $derived(
    studio.project.nodes
      .filter(node => node.type !== '__note')
      .map(node => {
        const def = definitionOf(studio.project, node);
        return {
          id: node.id,
          label: node.label,
          tag: node.tag,
          quantity: quantityOf(node),
          icon: def?.icon ?? 'box',
          color: categoryColor(def)
        };
      })
  );

  function fmt(value: number): string {
    return new Intl.NumberFormat(locale(), { maximumFractionDigits: 2 }).format(value);
  }

  function closeOnMobile(): void {
    if (typeof window !== 'undefined' && window.innerWidth < 1024) studio.ui.mobileInspectorOpen = false;
  }

  function revealNode(id: string): void {
    studio.revealNode(id);
    closeOnMobile();
  }
</script>

<aside
  class="fixed inset-y-0 right-0 z-40 flex w-[min(340px,90vw)] shrink-0 flex-col border-l border-slate-200/80 bg-white shadow-2xl transition-transform duration-200 ease-out lg:static lg:z-auto lg:translate-x-0 lg:shadow-none {studio.ui.mobileInspectorOpen
    ? 'translate-x-0'
    : 'translate-x-full'} {studio.ui.inspectorOpen ? 'lg:flex' : 'lg:hidden'}"
  aria-label={title}
>
  <div class="flex h-14 shrink-0 items-center justify-between gap-2 border-b border-slate-100 px-4">
    <h2 class="min-w-0 truncate text-sm font-semibold text-slate-900">{title}</h2>
    <button
      type="button"
      class="btn btn-ghost btn-icon btn-sm lg:hidden"
      aria-label={t('Close')}
      onclick={() => studio.closeMobilePanels()}
    >
      <Icon name="close" size={18} />
    </button>
  </div>

  <div class="scrollbar-thin min-h-0 flex-1 overflow-y-auto px-4 py-4">
    {#key revision}
      {#if selectedEdge}
        <EdgeInspector edge={selectedEdge} />
      {:else if selectedZone}
        <div class="space-y-4">
          <div class="space-y-3">
            <Field
              label={t('Room / zone name')}
              value={selectedZone.label}
              onchange={value => apply(studio.updateZoneField(selectedZone.id, 'label', value))}
            />
            <Field
              label={t('Colour')}
              type="color"
              value={selectedZone.color}
              onchange={value => apply(studio.updateZoneField(selectedZone.id, 'color', value))}
            />
            <div class="grid grid-cols-2 gap-2.5">
              <Field
                label={t('Width')}
                type="number"
                min={60}
                max={20000}
                step={20}
                value={selectedZone.width}
                onchange={value => apply(studio.updateZoneField(selectedZone.id, 'width', value))}
              />
              <Field
                label={t('Height')}
                type="number"
                min={60}
                max={20000}
                step={20}
                value={selectedZone.height}
                onchange={value => apply(studio.updateZoneField(selectedZone.id, 'height', value))}
              />
            </div>
            <p class="hint">
              {t('Drag the zone by its title. Use its handle to resize it. Components remain independent.')}
            </p>
          </div>
          <button type="button" class="btn btn-secondary w-full" onclick={() => studio.alignZones(true)}>
            <Icon name="grid" size={16} />
            {t('Align zone to grid')}
          </button>
          <button type="button" class="btn btn-danger w-full" onclick={() => studio.deleteSelection()}>
            <Icon name="trash" size={16} />
            {t('Delete zone')}
          </button>
        </div>
      {:else if selectedNodes.length > 1}
        <div class="space-y-4">
          <div>
            <h3 class="text-sm font-semibold text-slate-900">{t('Multiple selection')}</h3>
            <p class="hint mt-1">{t('Move, duplicate or delete these items together.')}</p>
          </div>
          <div class="grid grid-cols-2 gap-2">
            <button type="button" class="btn btn-secondary" onclick={() => studio.alignSelection('left')}>
              {t('Align left')}
            </button>
            <button type="button" class="btn btn-secondary" onclick={() => studio.alignSelection('top')}>
              {t('Align top')}
            </button>
            <button type="button" class="btn btn-secondary" onclick={() => studio.alignSelection('x')}>
              {t('Distribute horizontally')}
            </button>
            <button type="button" class="btn btn-secondary" onclick={() => studio.alignSelection('y')}>
              {t('Distribute vertically')}
            </button>
          </div>
          <div class="space-y-2 border-t border-slate-100 pt-5 mt-5">
            <button type="button" class="btn btn-secondary w-full" onclick={() => studio.duplicateSelection()}>
              <Icon name="copy" size={16} />
              {t('Duplicate selection')}
            </button>
            <button type="button" class="btn btn-danger w-full" onclick={() => studio.deleteSelection()}>
              <Icon name="trash" size={16} />
              {t('Delete')}
            </button>
          </div>
        </div>
      {:else if singleNode}
        <NodeInspector node={singleNode} />
      {:else}
        <div class="space-y-5">
          <section>
            <div class="section-title">{t('Overview')}</div>
            <h2 class="break-words text-xl font-semibold tracking-tight text-slate-900">{studio.project.name}</h2>
            <div class="mt-3 grid grid-cols-2 gap-2">
              <div class="rounded-xl border border-slate-200/80 bg-slate-50/60 px-3 py-2.5">
                <strong class="block text-lg font-semibold tabular-nums leading-tight text-slate-900">{fmt(componentCount)}</strong>
                <span class="text-[11px] text-slate-500">{t('components')}</span>
              </div>
              <div class="rounded-xl border border-slate-200/80 bg-slate-50/60 px-3 py-2.5">
                <strong class="block text-lg font-semibold tabular-nums leading-tight text-slate-900">{fmt(studio.project.edges.length)}</strong>
                <span class="text-[11px] text-slate-500">{t('connections')}</span>
              </div>
            </div>
            <div class="mt-4">
              <div class="flex items-center justify-between gap-2 text-xs">
                <span class="min-w-0 truncate font-medium text-slate-700">{activeBoard.name}</span>
                <strong class="shrink-0 tabular-nums text-slate-600">{fmt(boardUsed)} / {fmt(boardCapacity)}</strong>
              </div>
              <div
                class="mt-1.5 h-1.5 overflow-hidden rounded-full bg-slate-100"
                role="progressbar"
                aria-label={activeBoard.name}
                aria-valuemin={0}
                aria-valuemax={boardCapacity}
                aria-valuenow={boardUsed}
              >
                <div class="h-full rounded-full bg-blue-600 transition-[width] duration-200" style="width: {boardPercent}%"></div>
              </div>
              <p class="hint mt-1.5">{fmt(boardFree)}{t(' free slot(s) on the board.')}</p>
            </div>
          </section>

          <section class="border-t border-slate-100 pt-5 mt-5">
            <div class="section-title">
              {t('Panels on the page')}
              <span class="text-[10px] font-semibold tabular-nums tracking-normal text-slate-400">{boards.length}</span>
            </div>
            <div class="space-y-3">
              <div>
                <span class="field-label">{t('Active panel')}</span>
                <Dropdown
                  value={activeBoard.id}
                  options={boardOptions}
                  onchange={value => studio.setActiveBoard(String(value))}
                  ariaLabel={t('Active panel')}
                />
              </div>
              <Field
                label={t('Board name')}
                value={activeBoard.name}
                maxlength={100}
                onchange={value => apply(studio.updateBoardField(activeBoard.id, 'name', value))}
              />
              <div class="grid grid-cols-2 gap-2.5">
                <Field
                  label={t('Rows')}
                  type="number"
                  min={1}
                  max={12}
                  step={1}
                  value={activeBoard.rows}
                  onchange={value => apply(studio.updateBoardField(activeBoard.id, 'rows', value))}
                />
                <div>
                  <span class="field-label">{t('Modules per row')}</span>
                  <Dropdown
                    value={activeBoard.columns}
                    options={columnOptions}
                    onchange={value => apply(studio.updateBoardField(activeBoard.id, 'columns', value))}
                    ariaLabel={t('Modules per row')}
                  />
                </div>
              </div>
              <Field
                label={t('Label strip height (mm)')}
                type="number"
                min={12}
                max={40}
                step={0.5}
                value={activeBoard.labelHeightMm ?? 20}
                onchange={value => apply(studio.updateBoardField(activeBoard.id, 'labelHeightMm', value))}
              />
              {#if studio.ui.mode === 'panel'}
                <div class="space-y-2.5">
                  {#each rowIndexes as index (index)}
                    <Field
              label="{t('Row label ')}{index + 1}"
                      value={activeBoard.rowLabels[index] ?? ''}
                      maxlength={100}
                      onchange={value => apply(studio.updateBoardRowLabel(activeBoard.id, index, value))}
                    />
                  {/each}
                </div>
              {/if}
              <button type="button" class="btn btn-secondary w-full" onclick={() => studio.autoMount()}>
                <Icon name="table" size={16} />
                {t('Place available devices')}
              </button>
              <p class="hint">{t('New devices are added to the active panel.')}</p>
              <div class="space-y-2">
                <button
                  type="button"
                  class="btn btn-secondary w-full"
                  disabled={boards.length >= MAX_BOARDS}
                  onclick={() => studio.addBoard()}
                >
                  <Icon name="plus" size={16} />
                  {t('Add a panel')}
                </button>
                <button
                  type="button"
                  class="btn btn-danger w-full"
                  disabled={boards.length <= 1}
                  onclick={() => studio.removeBoard()}
                >
                  <Icon name="trash" size={16} />
                  {t('Remove this panel')}
                </button>
              </div>
              <p class="hint">{t('Removing a panel keeps its devices in the reserve and diagram.')}</p>
            </div>
          </section>

          <section class="border-t border-slate-100 pt-5 mt-5">
            <div class="section-title">{t('Diagram connections')}</div>
            <div class="space-y-3">
              <div>
                <span class="field-label">{t('Type for new connections')}</span>
                <Dropdown
                  value={studio.ui.wireChoice}
                  options={wireChoiceOptions}
                  onchange={value => studio.setWireChoice(String(value))}
                  ariaLabel={t('Type for new connections')}
                />
              </div>
              <label class="flex cursor-pointer items-center justify-between gap-3">
                <span class="text-[13px] font-medium text-slate-600">{t('Show labels')}</span>
                <input
                  type="checkbox"
                  class="switch"
                  checked={studio.project.settings.wireLabels}
                  onchange={event => {
                    const target = event.currentTarget;
                    if (!studio.updateSettingsField('wireLabels', target.checked)) {
                      target.checked = studio.project.settings.wireLabels;
                    }
                  }}
                />
              </label>
              <button type="button" class="btn btn-secondary w-full" onclick={() => studio.openDialog('connect')}>
                <Icon name="wire" size={16} />
                {t('Create a connection')}
              </button>
            </div>
          </section>

          {#if studio.ui.mode === 'schematic' && studio.project.zones.length > 0}
            <section class="border-t border-slate-100 pt-5 mt-5">
              <button type="button" class="btn btn-secondary w-full" onclick={() => studio.alignZones(false)}>
                <Icon name="grid" size={16} />
                {t('Align all zones')}
              </button>
              <p class="hint mt-2">
                {t('Zone edges align with the grid points. Devices stay in place.')}
              </p>
            </section>
          {/if}

          <section class="border-t border-slate-100 pt-5 mt-5">
            <div class="section-title">{t('Project items')}</div>
            {#if elementRows.length}
              <div class="-mx-1 space-y-0.5">
                {#each elementRows as row (row.id)}
                  <button
                    type="button"
                    class="flex w-full items-center gap-2.5 rounded-lg px-2 py-1.5 text-left transition hover:bg-slate-50"
                    onclick={() => revealNode(row.id)}
                  >
                    <span
                      class="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg"
                      style="color: {row.color}; background: {row.color}14;"
                    >
                      <Icon name={row.icon} size={16} />
                    </span>
                    <span class="min-w-0 flex-1 truncate text-[12.5px] font-medium text-slate-700">
                      {row.label}{#if row.quantity > 1}<span class="text-slate-400"> · ×{fmt(row.quantity)}</span>{/if}
                    </span>
                    {#if row.tag}
                      <span class="shrink-0 rounded-md bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold text-slate-500">
                        {row.tag}
                      </span>
                    {/if}
                  </button>
                {/each}
              </div>
            {:else}
              <p class="hint">{t('Add a component from the library.')}</p>
            {/if}
          </section>

          <section class="border-t border-slate-100 pt-5 mt-5">
            <p class="hint">
              {t('Drawing and inventory. The diagram does not size protective devices or certify installation compliance.')}
            </p>
          </section>
        </div>
      {/if}
    {/key}
  </div>
</aside>
