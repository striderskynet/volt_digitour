<script lang="ts">
  import { studio } from '../../state/studio.svelte';
  import { t } from '../../i18n.svelte';
  import { portsOf, isNetworkDevice, suggestedWireKind } from '../../domain/geometry';
  import { portLabel } from '../../domain/catalog';
  import { wireKindOptions } from '../../domain/kinds';
  import type { CatalogPort, DiagramNode, WireKind } from '../../types';
  import Dialog from '../Dialog.svelte';
  import Dropdown from '../Dropdown.svelte';
  import Icon from '../Icon.svelte';

  const NETWORK_KINDS: WireKind[] = ['ethernet', 'wifi', 'fiber'];
  const AUTO_KINDS: WireKind[] = ['ethernet', 'wifi', 'fiber', 'audio'];
  const payload = studio.dialog?.name === 'connect' ? studio.dialog : null;

  function eligibleNodes(): DiagramNode[] {
    return studio.project.nodes.filter(node => node.type !== '__note' && portsOf(studio.project, node).length > 0);
  }

  const eligible = $derived(eligibleNodes());

  function preferredPort(node: DiagramNode | undefined, side: 'top' | 'bottom'): string {
    if (!node) return '';
    const ports = portsOf(studio.project, node);
    if (isNetworkDevice(node, studio.project)) {
      const network = ports.find(port => NETWORK_KINDS.includes(port.kind as WireKind));
      if (network) return network.id;
    }
    return (ports.find(port => (port.side || 'top') === side) ?? ports[0])?.id ?? '';
  }

  function portById(node: DiagramNode | undefined, portId: string | undefined): CatalogPort | undefined {
    if (!node || !portId) return undefined;
    return portsOf(studio.project, node).find(port => port.id === portId);
  }

  function autoKind(fromPort: CatalogPort | undefined, toPort: CatalogPort | undefined, fallback: WireKind): WireKind {
    const source = fromPort?.kind === 'any' && toPort ? toPort : fromPort;
    const suggested = suggestedWireKind(source);
    return AUTO_KINDS.includes(suggested) ? suggested : fallback;
  }

  const initialFrom = (() => {
    const candidates = eligibleNodes();
    const requested = payload?.fromNodeId;
    if (requested) {
      const match = candidates.find(node => node.id === requested);
      if (match) return match;
    }
    const selected = studio.selectedNode;
    if (selected && candidates.some(node => node.id === selected.id)) return selected;
    return candidates[0];
  })();
  const initialFromPortId = portById(initialFrom, payload?.fromPortId)?.id ?? preferredPort(initialFrom, 'bottom');
  const initialTo = eligibleNodes().find(node => node.id !== initialFrom?.id);
  const initialToPortId = preferredPort(initialTo, 'top');

  let fromNodeId = $state(initialFrom?.id ?? '');
  let fromPortId = $state(initialFromPortId);
  let toNodeId = $state(initialTo?.id ?? '');
  let toPortId = $state(initialToPortId);
  let kind = $state<WireKind>(autoKind(portById(initialFrom, initialFromPortId), portById(initialTo, initialToPortId), 'ac'));

  const fromNode = $derived(eligible.find(node => node.id === fromNodeId));
  const toNode = $derived(eligible.find(node => node.id === toNodeId));
  const fromPorts = $derived(portsOf(studio.project, fromNode));
  const toPorts = $derived(portsOf(studio.project, toNode));

  function nodeLabel(node: DiagramNode): string {
    return node.tag ? `${node.tag} · ${node.label}` : node.label;
  }

  const fromNodeOptions = $derived(eligible.map(node => ({ value: node.id, label: nodeLabel(node) })));
  const toNodeOptions = $derived(
    eligible.filter(node => node.id !== fromNodeId).map(node => ({ value: node.id, label: nodeLabel(node) }))
  );
  const fromPortOptions = $derived(fromPorts.map(port => ({ value: port.id, label: portLabel(port) })));
  const toPortOptions = $derived(toPorts.map(port => ({ value: port.id, label: portLabel(port) })));
  const kindOptions = $derived.by(() => wireKindOptions());

  const canSubmit = $derived(
    eligible.length >= 2 && !!fromNode && !!toNode && fromNodeId !== toNodeId && !!fromPortId && !!toPortId
  );

  function handleFromNode(value: string): void {
    fromNodeId = value;
    const node = eligible.find(item => item.id === value);
    fromPortId = preferredPort(node, 'bottom');
    let target = eligible.find(item => item.id === toNodeId && item.id !== value);
    if (!target) {
      target = eligible.find(item => item.id !== value);
      toNodeId = target?.id ?? '';
      toPortId = preferredPort(target, 'top');
    }
    kind = autoKind(portById(node, fromPortId), portById(target, toPortId), kind);
  }

  function handleFromPort(value: string): void {
    fromPortId = value;
    kind = autoKind(portById(fromNode, value), portById(toNode, toPortId), kind);
  }

  function handleToNode(value: string): void {
    toNodeId = value;
    toPortId = preferredPort(eligible.find(node => node.id === value), 'top');
  }

  function handleSubmit(event: SubmitEvent): void {
    event.preventDefault();
    if (!canSubmit) return;
    try {
    studio.connectNodes(fromNodeId, fromPortId, toNodeId, toPortId, kind, 'dialog');
      studio.closeDialog();
      studio.setMode('schematic');
      studio.toast(t('Connection created.'), 'success');
    } catch (error) {
      studio.toast(error instanceof Error ? error.message : String(error), 'error');
    }
  }
</script>

<Dialog open={true} title={t('Connect two components')} eyebrow={t('Connection')} size="md" onclose={() => studio.closeDialog()}>
  {#if eligible.length < 2}
    <div class="flex flex-col items-center gap-2 rounded-2xl border border-dashed border-slate-200 bg-slate-50/60 px-4 py-10 text-center">
      <span class="flex h-11 w-11 items-center justify-center rounded-xl bg-white text-slate-400 shadow-xs ring-1 ring-slate-200/70">
        <Icon name="wire" size={22} />
      </span>
      <p class="max-w-sm text-[13px] text-slate-600">{t('Add at least two components to create a connection.')}</p>
    </div>
  {:else}
    <form id="connection-form" class="space-y-5" onsubmit={handleSubmit}>
      <div class="grid gap-4 sm:grid-cols-2">
        <div class="space-y-3.5 rounded-2xl border border-slate-200/80 bg-slate-50/50 p-4">
          <div>
            <span class="field-label">{t('Source component')}</span>
            <Dropdown
              value={fromNodeId}
              options={fromNodeOptions}
              onchange={value => handleFromNode(String(value))}
              ariaLabel={t('Source component')}
            />
          </div>
          <div>
            <span class="field-label">{t('Source terminal')}</span>
            <Dropdown
              value={fromPortId}
              options={fromPortOptions}
              onchange={value => handleFromPort(String(value))}
              ariaLabel={t('Source terminal')}
            />
          </div>
        </div>
        <div class="space-y-3.5 rounded-2xl border border-slate-200/80 bg-slate-50/50 p-4">
          <div>
            <span class="field-label">{t('Destination component')}</span>
            <Dropdown
              value={toNodeId}
              options={toNodeOptions}
              onchange={value => handleToNode(String(value))}
              ariaLabel={t('Destination component')}
            />
          </div>
          <div>
            <span class="field-label">{t('Destination terminal')}</span>
            <Dropdown
              value={toPortId}
              options={toPortOptions}
              onchange={value => (toPortId = String(value))}
              ariaLabel={t('Destination terminal')}
            />
          </div>
        </div>
      </div>

      {#if !canSubmit}
        <p class="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2.5 text-xs leading-relaxed text-amber-800" role="alert">
          <Icon name="help" size={15} class="mt-0.5 shrink-0" />
          {t('Choose different source and destination components.')}
        </p>
      {/if}

      <div>
        <span class="field-label">{t('Connection type')}</span>
        <Dropdown
          value={kind}
          options={kindOptions}
          onchange={value => (kind = String(value) as WireKind)}
          ariaLabel={t('Connection type')}
        />
      </div>

      <p class="hint">{t('Choose the two terminals. You can also click terminals directly in the diagram.')}</p>
    </form>
  {/if}

  {#snippet footer()}
    {#if eligible.length < 2}
      <button type="button" class="btn btn-secondary" onclick={() => studio.closeDialog()}>{t('Close')}</button>
    {:else}
      <button type="button" class="btn btn-secondary" onclick={() => studio.closeDialog()}>{t('Cancel')}</button>
      <button type="submit" form="connection-form" class="btn btn-primary" disabled={!canSubmit}>
        <Icon name="wire" size={15} />
        {t('Create connection')}
      </button>
    {/if}
  {/snippet}
</Dialog>
