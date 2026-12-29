<script lang="ts">
  import type { DiagramNode } from '../../types';
  import { studio } from '../../state/studio.svelte';
  import { t } from '../../i18n.svelte';
  import { definitionOf } from '../../domain/catalog';
  import { defaultPortCount, isPassive, supportsPortCount } from '../../domain/network';
  import Dropdown from '../Dropdown.svelte';
  import Icon from '../Icon.svelte';
  import Field from './Field.svelte';

  let { node }: { node: DiagramNode } = $props();

  let revision = $state(0);
  function apply(ok: boolean): boolean {
    if (!ok) revision += 1;
    return ok;
  }

  const def = $derived(definitionOf(studio.project, node));
  const passive = $derived(isPassive(def));
  const portConfigurable = $derived(supportsPortCount(def));
  const portCount = $derived(node.props.portCount ?? defaultPortCount(def) ?? 1);
  const portOptions = $derived(Array.from({ length: 48 }, (_, index) => ({ value: index + 1, label: t('{count} ports', { count: index + 1 }) })));
  const portHint = $derived(
    node.type === 'patch_panel'
      ? t('Each patch panel port has a rear connection and a front connection.')
      : t('WAN, uplink, DMZ, Wi-Fi and power interfaces are independent of this number.')
  );
  const modeOptions = $derived([
    { value: 'dhcp', label: t('DHCP / automatic') },
    { value: 'static', label: t('Static address') }
  ]);
  const mode = $derived(node.props.networkMode || 'dhcp');

  function update(key: string, value: string): boolean {
    return apply(studio.updateNodeProp(node.id, key, value));
  }
</script>

{#key revision}
  {#if portConfigurable}
    <section class="border-t border-slate-100 pt-5 mt-5">
      <div class="section-title">{t('Network ports')}</div>
      <div>
        <span class="field-label">{t('Number of LAN / RJ45 ports')}</span>
        <Dropdown
          value={portCount}
          options={portOptions}
          onchange={value => apply(studio.updateNodeProp(node.id, 'portCount', value))}
          ariaLabel={t('Number of LAN / RJ45 ports')}
        />
      </div>
      <p class="hint mt-2">{portHint}</p>
    </section>
  {/if}

  {#if passive}
    <section class="border-t border-slate-100 pt-5 mt-5">
      <div class="section-title">{t('Passive equipment')}</div>
      <p class="hint">{t('Outlet / patch panel: labels and connections, without an IP or MAC address.')}</p>
    </section>
  {:else}
    <section class="border-t border-slate-100 pt-5 mt-5">
      <div class="section-title"><Icon name="network" size={15} /> {t('Network identity')}</div>
      <div class="space-y-3">
        <Field
          label={t('Hostname / network name')}
          value={node.props.hostname ?? ''}
          maxlength={253}
          onchange={value => update('hostname', value)}
        />
        <div>
          <span class="field-label">{t('IP addressing')}</span>
          <Dropdown
            value={mode}
            options={modeOptions}
            onchange={value => apply(studio.updateNodeProp(node.id, 'networkMode', String(value)))}
            ariaLabel={t('IP addressing')}
          />
        </div>
        <Field
          label={t('IP address (IPv4 / IPv6)')}
          value={node.props.ip ?? ''}
          maxlength={253}
          placeholder="192.168.1.10 / 2001:db8::10"
          onchange={value => update('ip', value)}
        />
        <Field
          label={t('MAC address')}
          value={node.props.mac ?? ''}
          maxlength={30}
          placeholder="AA:BB:CC:DD:EE:FF"
          mono
          onchange={value => update('mac', value)}
        />
        <div class="grid grid-cols-2 gap-2.5">
          <Field
            label={t('Subnet mask / prefix')}
            value={node.props.subnet ?? ''}
            placeholder="255.255.255.0 / 24"
            onchange={value => update('subnet', value)}
          />
          <Field
            label={t('VLAN')}
            type="number"
            min={1}
            max={4094}
            step={1}
            value={node.props.vlan ?? ''}
            onchange={value => update('vlan', value)}
          />
        </div>
        <Field label={t('Gateway')} value={node.props.gateway ?? ''} onchange={value => update('gateway', value)} />
        <Field label={t('DNS servers')} value={node.props.dns ?? ''} onchange={value => update('dns', value)} />
        <div class="grid grid-cols-2 gap-2.5">
          <Field label={t('Wi-Fi SSID')} value={node.props.ssid ?? ''} onchange={value => update('ssid', value)} />
          <Field
            label={t('Link speed')}
            value={node.props.linkSpeed ?? ''}
            placeholder="1 Gbit/s"
            onchange={value => update('linkSpeed', value)}
          />
        </div>
        <Field
          label={t('Other interfaces / network notes')}
          textarea
          rows={3}
          maxlength={4000}
          value={node.props.networkNotes ?? ''}
          onchange={value => update('networkNotes', value)}
        />
        <p class="hint">{t('Enter the primary interface. You can document additional interfaces in the notes.')}</p>
      </div>
    </section>
  {/if}
{/key}
