<script lang="ts">
  import type { CatalogPort, DiagramNode, PortKind, WireKind } from '../../types';
  import { studio } from '../../state/studio.svelte';
  import { locale, t } from '../../i18n.svelte';
  import {
    catalogDescription,
    catalogName,
    categoryColor,
    categoryName,
    categoryOf,
    definitionOf,
    portLabel
  } from '../../domain/catalog';
  import {
    DIFFERENTIAL_TYPES,
    LABEL_ICONS,
    MAX_PANEL_ICONS,
    deviceFace,
    differentialType,
    panelCaption,
    quantityOf,
    supportsQuantity
  } from '../../domain/devices';
  import { isNetworkNode } from '../../domain/network';
  import { portsOf } from '../../domain/geometry';
  import { KINDS } from '../../domain/kinds';
  import { nextNodePortId } from '../../domain/ports';
  import { nodeBoard } from '../../domain/panels';
  import Dropdown from '../Dropdown.svelte';
  import Icon from '../Icon.svelte';
  import Field from './Field.svelte';
  import NetworkFields from './NetworkFields.svelte';

  let { node }: { node: DiagramNode } = $props();

  let revision = $state(0);
  let editingPorts = $state(false);
  function apply(ok: boolean): boolean {
    // Rejected edits usually happen in a dropdown that keeps its local value; rebuilding the keyed body shows the stored value again.
    if (!ok) revision += 1;
    return ok;
  }

  const def = $derived(definitionOf(studio.project, node));
  const isNote = $derived(node.type === '__note');
  const category = $derived(categoryOf(def));
  const color = $derived(categoryColor(def));
  const quantity = $derived(quantityOf(node));
  const network = $derived(isNetworkNode(node, def));
  const face = $derived(deviceFace(node, def));
  const isMeterProbe = $derived(['clamp_meter', 'split_core_ct'].includes(node.type));
  const showAppearance = $derived(isMeterProbe || node.modules > 0 || face === 'service_breaker');
  const caption = $derived(panelCaption(node, def));
  const board = $derived(nodeBoard(studio.project, node));
  const targetBoardId = $derived(board?.id ?? studio.activeBoard.id);
  const ports = $derived(portsOf(studio.project, node));
  const boardOptions = $derived(studio.allBoards.map(item => ({ value: item.id, label: item.name })));
  const labelMode = $derived(node.props.panelLabelMode ?? 'auto');
  const hasCustomPorts = $derived(Array.isArray(node.props.ports));
  const iconIndexes = Array.from({ length: MAX_PANEL_ICONS }, (_, index) => index);

  const labelModeOptions = $derived([
    { value: 'auto', label: t('Automatic') },
    { value: 'custom', label: t('Custom') },
    { value: 'none', label: t('No identification label') }
  ]);
  const iconOptions = $derived([
    { value: '', label: t('No icon') },
    { value: 'auto', label: t('Automatic') },
    ...LABEL_ICONS.filter(([id]) => id).map(([id, label]) => ({ value: id, label: t(label) }))
  ]);
  const faceOptions = $derived(
    [
      ['', t('Automatic')],
      ['breaker', t('Circuit breaker')],
      ['rcd', t('Residual-current device')],
      ['meter', t('Digital meter')],
      ['contactor', t('Contactor')],
      ['rotary', t('Rotary isolator')],
      ['surge', t('Cartridge surge protector')],
      ['socket', t('DIN rail socket')],
      ['blank', t('Blanking plate')],
      ['service_breaker', t('Service breaker enclosure')]
    ]
      .filter(([id]) => !node.modules || id !== 'service_breaker')
      .map(([value, label]) => ({ value, label }))
  );
  const selectorOptions = $derived([
    { value: '', label: t('Not specified') },
    { value: 'off', label: '0 · ' + t('Off') },
    ...(face === 'contactor' ? [{ value: 'auto', label: 'AUTO' }] : []),
    { value: 'on', label: 'I · ' + t('On') }
  ]);
  const differentialOptions = $derived(DIFFERENTIAL_TYPES.map(type => ({ value: type, label: type || t('Not specified / no RCD') })));
  const selectivityOptions = $derived([
    { value: '', label: t('Not specified') },
    { value: 'S', label: t('S · selective') }
  ]);
  const portSideOptions = $derived([
    { value: 'top', label: t('Input') },
    { value: 'bottom', label: t('Output') },
    { value: 'left', label: t('Left') },
    { value: 'right', label: t('Right') }
  ]);
  const portKindOptions = $derived([
    { value: 'any', label: t('Generic') },
    { value: 'ac', label: t('AC') },
    { value: 'dc', label: t('DC') },
    { value: 'signal', label: t('Signal') },
    { value: 'earth', label: t('Earth') },
    { value: 'audio', label: t('Audio') },
    { value: 'ethernet', label: t('Ethernet') },
    { value: 'wifi', label: t('Wi-Fi') },
    { value: 'fiber', label: t('Fiber') }
  ]);
  const showDifferential = $derived(
    (!!def && (def.category === 'protection' || def.category === 'custom' || def.icon === 'rcd')) ||
      !!node.props.sensitivity ||
      !!differentialType(node, def)
  );
  const showProtectionExtras = $derived(
    !isMeterProbe && (def?.category === 'protection' || !!node.props.selectivity || !!node.props.ratingRange)
  );
  const showCapacity = $derived(node.type.includes('battery') || !!node.props.capacity);

  const positionText = $derived.by(() => {
    if (!node.mount) return t('This device is not mounted on a DIN rail.');
    const mounted = nodeBoard(studio.project, node);
    return `${mounted?.name ?? ''} · ${t('Row ')}${node.mount.row + 1} · ${t('Position')} ${fmt(node.mount.col + 1)} · ${fmt(node.modules)}${t(' module(s)')}`;
  });

  function fmt(value: number): string {
    return new Intl.NumberFormat(locale(), { maximumFractionDigits: 2 }).format(value);
  }

  function portColor(kind: PortKind): string {
    const key: WireKind = kind === 'dc' ? 'dcplus' : kind === 'any' ? 'ac' : kind;
    return KINDS[key].color;
  }

  function isPending(portId: string): boolean {
    return studio.ui.pending?.node === node.id && studio.ui.pending?.port === portId;
  }

  function closeOnMobile(): void {
    if (typeof window !== 'undefined' && window.innerWidth < 1024) studio.ui.mobileInspectorOpen = false;
  }

  function startFromPort(portId: string): void {
    studio.handlePort(node.id, portId);
    closeOnMobile();
  }

  function editPort(index: number, patch: Partial<CatalogPort>): void {
    const next = ports.map((port, itemIndex) => (itemIndex === index ? { ...port, ...patch } : { ...port }));
    apply(studio.setNodePorts(node.id, next));
  }

  function addPort(): void {
    const label = t('Terminal {number}', { number: ports.length + 1 });
    apply(
      studio.setNodePorts(node.id, [
        ...ports.map(port => ({ ...port })),
        { id: nextNodePortId(ports), label, labelEs: label, side: 'bottom', kind: 'any' }
      ])
    );
  }

  function removePort(portId: string): void {
    apply(studio.setNodePorts(node.id, ports.filter(port => port.id !== portId).map(port => ({ ...port }))));
  }

  function resetPorts(): void {
    if (apply(studio.setNodePorts(node.id, null))) editingPorts = false;
  }

  function clearPanelLabel(): void {
    // updateNodeProp has no key for panelIcons, so the whole label is cleared in one history step.
    try {
      studio.commit(draft => {
        const target = draft.nodes.find(item => item.id === node.id);
        if (!target) return;
        target.props.panelHeading = '';
        target.props.panelIcons = [];
      });
    } catch (error) {
      studio.fail(error);
    }
  }
</script>

{#key revision}
  {#if isNote}
    <div class="space-y-3">
      <Field
        label={t('Title')}
        value={node.label}
        onchange={value => apply(studio.updateNodeField(node.id, 'label', value))}
      />
      <Field
        label={t('Text')}
        textarea
        rows={6}
        value={node.props.text ?? ''}
        onchange={value => apply(studio.updateNodeProp(node.id, 'text', value))}
      />
      <div class="grid grid-cols-2 gap-2.5">
        <Field
          label={t('Width')}
          type="number"
          min={100}
          max={2000}
          value={node.width || 220}
          onchange={value => apply(studio.updateNodeField(node.id, 'width', value))}
        />
        <Field
          label={t('Height')}
          type="number"
          min={60}
          max={2000}
          value={node.height || 120}
          onchange={value => apply(studio.updateNodeField(node.id, 'height', value))}
        />
      </div>
      <button type="button" class="btn btn-danger w-full" onclick={() => studio.deleteSelection()}>
        <Icon name="trash" size={16} />
        {t('Delete note')}
      </button>
    </div>
  {:else}
    <div class="space-y-5">
      <section>
        <div class="flex items-start gap-3">
          <span
            class="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl"
            style="color: {color}; background: {color}14;"
          >
            <Icon name={def?.icon ?? 'box'} size={26} />
          </span>
          <div class="min-w-0">
            <p class="text-sm font-semibold leading-snug text-slate-900">{catalogName(def)}</p>
            <p class="mt-0.5 text-xs text-slate-400">{categoryName(category)}</p>
          </div>
        </div>
        {#if catalogDescription(def)}
          <p class="hint mt-3">{catalogDescription(def)}</p>
        {/if}
      </section>

      <section class="border-t border-slate-100 pt-5 mt-5">
        <div class="space-y-3">
          <Field
            label={t('Display name')}
            value={node.label}
            onchange={value => apply(studio.updateNodeField(node.id, 'label', value))}
          />
          <div class="grid grid-cols-2 gap-2.5">
            <Field
              label={t('Tag')}
              value={node.tag}
              maxlength={50}
              onchange={value => apply(studio.updateNodeField(node.id, 'tag', value))}
            />
            <Field
              label={t('Circuit')}
              value={node.props.circuit ?? ''}
              onchange={value => apply(studio.updateNodeProp(node.id, 'circuit', value))}
            />
          </div>
          <Field
            label={t('Room / location')}
            value={node.props.location ?? ''}
            onchange={value => apply(studio.updateNodeProp(node.id, 'location', value))}
          />
        </div>
      </section>

      {#if network}
        <NetworkFields {node} />
      {/if}

      {#if supportsQuantity(node, def)}
        <section class="border-t border-slate-100 pt-5 mt-5">
          <div class="section-title">{t('Group on the diagram')}</div>
          <Field
            label={t('Quantity')}
            type="number"
            min={1}
            max={999}
            step={1}
            inputmode="numeric"
            value={quantity}
            onchange={value => apply(studio.updateNodeProp(node.id, 'quantity', value))}
          />
          <p class="hint mt-2">{t('One symbol represents this number of identical items.')}</p>
          <p class="hint">{t('Specifications remain stated for one item.')}</p>
        </section>
      {/if}

      {#if node.modules > 0}
        <section class="border-t border-slate-100 pt-5 mt-5">
          <div class="section-title">{t('Circuit breaker identification')}</div>
          <div class="space-y-3">
            <div>
              <span class="field-label">{t('Identification display')}</span>
              <Dropdown
                value={labelMode}
                options={labelModeOptions}
                onchange={value => apply(studio.setPanelLabelMode(node.id, String(value)))}
                ariaLabel={t('Identification display')}
              />
            </div>

            <div class="rounded-xl border border-dashed border-slate-200 bg-slate-50/60 p-3" role="img" aria-label={t('Circuit breaker identification')}>
              {#if !caption.text && !caption.icons.length}
                <p class="text-center text-[11px] text-slate-400">{t('No text or icons')}</p>
              {:else}
                <div class="rounded-lg border border-slate-300 bg-white px-2.5 py-2 shadow-xs">
                  {#if caption.text}
                    <p class="truncate text-xs font-semibold text-slate-800" title={caption.text}>{caption.text}</p>
                  {/if}
                  {#if caption.icons.length}
                    <div class="mt-1 flex items-center gap-1.5 text-slate-500">
                      {#each caption.icons as icon (icon.id)}
                        <span title={icon.label}><Icon name={icon.id} size={15} /></span>
                      {/each}
                    </div>
                  {/if}
                </div>
              {/if}
            </div>

            <Field
              label={t('Label strip height (mm)')}
              type="number"
              min={12}
              max={40}
              step={0.5}
              value={board?.labelHeightMm ?? 20}
              onchange={value => apply(studio.updateBoardField(targetBoardId, 'labelHeightMm', value))}
            />
            <p class="hint">{t('The height applies to the rows in this panel.')}</p>

            {#if labelMode === 'custom'}
              <Field
                label={t('Text at the top')}
                textarea
                rows={2}
                maxlength={4096}
                value={node.props.panelHeading ?? ''}
                onchange={value => apply(studio.updateNodeProp(node.id, 'panelHeading', value))}
              />
              <div>
                <div class="section-title mb-2">{t('Icons (up to 4)')}</div>
                <div class="grid grid-cols-2 gap-2.5">
                  {#each iconIndexes as index (index)}
                    <div>
                      <span class="field-label">{t('Icon {number}', { number: index + 1 })}</span>
                      <Dropdown
                        value={node.props.panelIcons?.[index] ?? ''}
                        options={iconOptions}
                        onchange={value => apply(studio.updatePanelIcon(node.id, index, String(value)))}
                        ariaLabel={t('Icon {number}', { number: index + 1 })}
                      />
                    </div>
                  {/each}
                </div>
              </div>
              <button type="button" class="btn btn-secondary w-full" onclick={clearPanelLabel}>
                <Icon name="trash" size={15} />
                {t('Clear text and icons')}
              </button>
            {:else if labelMode === 'auto'}
              <button
                type="button"
                class="btn btn-secondary w-full"
                onclick={() => apply(studio.setPanelLabelMode(node.id, 'custom'))}
              >
                <Icon name="settings" size={16} />
                {t('Customize identification')}
              </button>
            {:else}
              <p class="hint">{t('Labels are hidden. Your custom entries are kept.')}</p>
            {/if}
            <p class="hint">{t('One text at the top, up to four icons underneath.')}</p>
          </div>
        </section>
      {/if}

      {#if showAppearance}
        <section class="border-t border-slate-100 pt-5 mt-5">
          {#if isMeterProbe}
            <div class="section-title">{t('Current measurement')}</div>
            <div class="space-y-3">
              <Field
                label={t('Measured value (manual entry)')}
                maxlength={40}
                value={node.props.meterValue ?? ''}
                onchange={value => apply(studio.updateNodeProp(node.id, 'meterValue', value))}
              />
              <Field
                label={t('Unit')}
                maxlength={16}
                value={node.props.meterUnit ?? ''}
                onchange={value => apply(studio.updateNodeProp(node.id, 'meterUnit', value))}
              />
              <Field
                label={t('Sensor ratio / range')}
                maxlength={60}
                value={node.props.ratingRange ?? ''}
                onchange={value => apply(studio.updateNodeProp(node.id, 'ratingRange', value))}
              />
              <p class="hint">{t('Descriptive reading entered manually; no live measurement.')}</p>
            </div>
          {:else}
            <div class="section-title">{t('Device appearance')}</div>
            <div class="space-y-3">
              <div>
                <span class="field-label">{t('Front face')}</span>
                <Dropdown
                  value={node.props.deviceFace ?? ''}
                  options={faceOptions}
                  onchange={value => apply(studio.updateNodeProp(node.id, 'deviceFace', String(value)))}
                  ariaLabel={t('Front face')}
                />
              </div>
              {#if face === 'meter'}
                <Field
                  label={t('Display reading')}
                  maxlength={40}
                  value={node.props.meterValue ?? ''}
                  onchange={value => apply(studio.updateNodeProp(node.id, 'meterValue', value))}
                />
                <Field
                  label={t('Unit')}
                  maxlength={16}
                  value={node.props.meterUnit ?? ''}
                  onchange={value => apply(studio.updateNodeProp(node.id, 'meterUnit', value))}
                />
                <p class="hint">{t('Manually entered value, without live measurement. Leave empty to display a dash.')}</p>
              {/if}
              {#if ['contactor', 'rotary', 'service_breaker'].includes(face)}
                <div>
                  <span class="field-label">{t('Selector position')}</span>
                  <Dropdown
                    value={node.props.selectorPosition ?? ''}
                    options={selectorOptions}
                    onchange={value => apply(studio.updateNodeProp(node.id, 'selectorPosition', String(value)))}
                    ariaLabel={t('Selector position')}
                  />
                </div>
                <p class="hint">{t('Position recorded for the drawing; this does not control the installation.')}</p>
              {/if}
              {#if face === 'service_breaker'}
                <p class="hint">{t('Device shown in the schematic, separate from the DIN rail.')}</p>
              {/if}
            </div>
          {/if}
        </section>
      {/if}

      <section class="border-t border-slate-100 pt-5 mt-5">
        <div class="section-title">
          {quantity > 1 ? t('Specifications per item') : t('Entered specifications')}
        </div>
        <div class="space-y-3">
          <div class="grid grid-cols-2 gap-2.5">
            <Field
              label={t('Current rating (A)')}
              value={node.props.rating ?? ''}
              onchange={value => apply(studio.updateNodeProp(node.id, 'rating', value))}
            />
            <Field
              label={t('Poles')}
              value={node.props.poles ?? ''}
              onchange={value => apply(studio.updateNodeProp(node.id, 'poles', value))}
            />
          </div>
          <div class="grid grid-cols-2 gap-2.5">
            <Field
              label={t('Voltage')}
              value={node.props.voltage ?? ''}
              onchange={value => apply(studio.updateNodeProp(node.id, 'voltage', value))}
            />
            <Field
              label={t('Power')}
              value={node.props.power ?? ''}
              onchange={value => apply(studio.updateNodeProp(node.id, 'power', value))}
            />
          </div>
          {#if showCapacity}
            <Field
              label={t('Capacity')}
              value={node.props.capacity ?? ''}
              onchange={value => apply(studio.updateNodeProp(node.id, 'capacity', value))}
            />
          {/if}
          <div class="grid grid-cols-2 gap-2.5">
            <Field
              label={t('Circuit breaker trip curve')}
              value={node.props.curve ?? ''}
              onchange={value => apply(studio.updateNodeProp(node.id, 'curve', value))}
            />
            <Field
              label={t('Residual-current sensitivity (mA)')}
              value={node.props.sensitivity ?? ''}
              onchange={value => apply(studio.updateNodeProp(node.id, 'sensitivity', value))}
            />
          </div>
          {#if showDifferential}
            <div>
              <span class="field-label">{t('RCD type')}</span>
              <Dropdown
                value={differentialType(node, def)}
                options={differentialOptions}
                onchange={value => apply(studio.updateNodeProp(node.id, 'differentialType', String(value)))}
                ariaLabel={t('RCD type')}
              />
            </div>
            <p class="hint">{t('Type AC / A is displayed on the RCD, separately from the circuit breaker trip curve.')}</p>
          {/if}
          {#if showProtectionExtras}
            <div class="grid grid-cols-2 gap-2.5">
              <div>
                <span class="field-label">{t('Selectivity')}</span>
                <Dropdown
                  value={node.props.selectivity ?? ''}
                  options={selectivityOptions}
                  onchange={value => apply(studio.updateNodeProp(node.id, 'selectivity', String(value)))}
                  ariaLabel={t('Selectivity')}
                />
              </div>
              <Field
                label={t('Adjustment range')}
                maxlength={60}
                value={node.props.ratingRange ?? ''}
                onchange={value => apply(studio.updateNodeProp(node.id, 'ratingRange', value))}
              />
            </div>
          {/if}
          <p class="hint">{t('Catalogue values are examples and can be edited.')}</p>
        </div>
      </section>

      <section class="border-t border-slate-100 pt-5 mt-5">
        <div class="section-title">{t('Board placement')}</div>
        <div class="space-y-3">
          <Field
            label={t('DIN width (0 = not on board)')}
            type="number"
            min={0}
            max={72}
            step={0.5}
            value={node.modules}
            onchange={value => apply(studio.updateNodeField(node.id, 'modules', value))}
          />
          {#if node.modules > 0}
            <div>
              <span class="field-label">{t('Destination panel')}</span>
              <Dropdown
                value={targetBoardId}
                options={boardOptions}
                onchange={value => apply(studio.moveNodeToBoard(node.id, String(value)))}
                ariaLabel={t('Destination panel')}
              />
            </div>
            <p class="hint">{positionText}</p>
            <button
              type="button"
              class="btn btn-secondary w-full"
              onclick={() => (node.mount ? studio.unmountNode(node.id) : studio.mountNode(node.id))}
            >
              <Icon name="table" size={16} />
              {node.mount ? t('Remove from rail') : t('Place on board')}
            </button>
          {:else}
            <p class="hint">{t('This component is only shown in the diagram.')}</p>
          {/if}
        </div>
      </section>

      <section class="border-t border-slate-100 pt-5 mt-5">
        <div class="section-title">{t('Product & inventory')}</div>
        <div class="space-y-3">
          <Field
            label={t('Manufacturer')}
            value={node.props.manufacturer ?? ''}
            onchange={value => apply(studio.updateNodeProp(node.id, 'manufacturer', value))}
          />
          <Field
            label={t('Product reference')}
            value={node.props.reference ?? ''}
            onchange={value => apply(studio.updateNodeProp(node.id, 'reference', value))}
          />
          <Field
            label={t('Entered unit price (€)')}
            type="number"
            min={0}
            max={10000000}
            step={0.01}
            value={node.props.price ?? ''}
            onchange={value => apply(studio.updateNodeProp(node.id, 'price', value))}
          />
          <Field
            label={t('Notes')}
            textarea
            rows={3}
            maxlength={6000}
            value={node.props.notes ?? ''}
            onchange={value => apply(studio.updateNodeProp(node.id, 'notes', value))}
          />
        </div>
      </section>

      <section class="border-t border-slate-100 pt-5 mt-5">
        <div class="flex items-center justify-between gap-2">
          <div class="section-title">{t('Terminals & connections')}</div>
          <button type="button" class="btn btn-ghost btn-sm px-2" onclick={() => (editingPorts = !editingPorts)}>
            {editingPorts ? t('Done') : t('Edit terminals')}
          </button>
        </div>
        {#if editingPorts}
          <div class="mt-2 space-y-2">
            {#each ports as port, index (port.id)}
              <div class="space-y-2 rounded-lg border border-slate-200 bg-slate-50/60 p-2">
                <div class="flex items-start gap-2">
                  <div class="min-w-0 flex-1">
                    <Field
                      label={t('Terminal name')}
                      value={portLabel(port)}
                      maxlength={50}
                      onchange={value => editPort(index, { label: value, labelEs: value })}
                    />
                  </div>
                  <button
                    type="button"
                    class="btn btn-ghost btn-icon btn-sm mt-5"
                    title={t('Remove terminal')}
                    aria-label={t('Remove terminal')}
                    onclick={() => removePort(port.id)}
                  >
                    <Icon name="trash" size={14} />
                  </button>
                </div>
                <div class="grid grid-cols-2 gap-2">
                  <div>
                    <span class="field-label">{t('Direction')}</span>
                    <Dropdown
                      value={port.side}
                      options={portSideOptions}
                      onchange={value => editPort(index, { side: String(value) as CatalogPort['side'] })}
                      ariaLabel={t('Direction')}
                      size="sm"
                    />
                  </div>
                  <div>
                    <span class="field-label">{t('Type')}</span>
                    <Dropdown
                      value={port.kind}
                      options={portKindOptions}
                      onchange={value => editPort(index, { kind: String(value) as PortKind })}
                      ariaLabel={t('Type')}
                      size="sm"
                    />
                  </div>
                </div>
              </div>
            {/each}
            <button type="button" class="btn btn-secondary w-full" onclick={addPort}>
              <Icon name="plus" size={15} />
              {t('Add terminal')}
            </button>
            {#if hasCustomPorts}
              <button type="button" class="btn btn-ghost w-full" onclick={resetPorts}>
                {t('Restore catalog terminals')}
              </button>
            {/if}
          </div>
        {/if}
        {#if ports.length}
          <div class="space-y-1 {editingPorts ? 'mt-3' : ''}">
            {#each ports as port (port.id)}
              <button
                type="button"
                class="flex w-full items-center gap-2 rounded-lg border px-2 py-1.5 text-left text-[12.5px] transition {isPending(port.id)
                  ? 'border-blue-200 bg-blue-50 font-medium text-blue-700'
                  : 'border-transparent text-slate-700 hover:border-slate-200 hover:bg-slate-50'}"
                title={t('Connect to another item')}
                onclick={() => startFromPort(port.id)}
              >
                <span class="h-2 w-2 shrink-0 rounded-full" style="background: {portColor(port.kind)};"></span>
                <span class="min-w-0 flex-1 truncate">{portLabel(port)}</span>
                <Icon name="plus" size={14} class="text-slate-400" />
              </button>
            {/each}
          </div>
        {:else if !editingPorts}
          <p class="mt-2 hint">{t('No terminals defined.')}</p>
        {/if}
        <button
          type="button"
          class="btn btn-secondary mt-3 w-full"
          onclick={() => studio.openDialog('connect', { fromNodeId: node.id })}
        >
          <Icon name="wire" size={16} />
          {t('Connect to another item')}
        </button>
      </section>

      <section class="border-t border-slate-100 pt-5 mt-5">
        <div class="grid grid-cols-2 gap-2">
          <button type="button" class="btn btn-secondary" onclick={() => studio.duplicateSelection()}>
            <Icon name="copy" size={16} />
            {t('Duplicate')}
          </button>
          <button type="button" class="btn btn-danger" onclick={() => studio.deleteSelection()}>
            <Icon name="trash" size={16} />
            {t('Delete')}
          </button>
        </div>
      </section>
    </div>
  {/if}
{/key}
