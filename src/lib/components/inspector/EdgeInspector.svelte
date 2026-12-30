<script lang="ts">
  import type { Edge } from '../../types';
  import { studio } from '../../state/studio.svelte';
  import { t } from '../../i18n.svelte';
  import { portLabel } from '../../domain/catalog';
  import { edgeGeometry, portsOf } from '../../domain/geometry';
  import { wireKindOptions } from '../../domain/kinds';
  import { MAX_COORD, MAX_TRACKS } from '../../domain/routing';
  import Dropdown from '../Dropdown.svelte';
  import Icon from '../Icon.svelte';
  import Field from './Field.svelte';

  let { edge }: { edge: Edge } = $props();

  let revision = $state(0);
  function apply(ok: boolean): boolean {
    if (!ok) revision += 1;
    return ok;
  }

  const fromNode = $derived(studio.project.nodes.find(node => node.id === edge.from.node));
  const toNode = $derived(studio.project.nodes.find(node => node.id === edge.to.node));
  const fromPort = $derived(fromNode ? portsOf(studio.project, fromNode).find(port => port.id === edge.from.port) : undefined);
  const toPort = $derived(toNode ? portsOf(studio.project, toNode).find(port => port.id === edge.to.port) : undefined);
  const fromTitle = $derived(fromNode?.tag || fromNode?.label || '-');
  const toTitle = $derived(toNode?.tag || toNode?.label || '-');

  // Recomputed on every route/offset/routing or geometry change.
  const geometry = $derived.by(() => {
    try {
      return edgeGeometry(studio.project, edge);
    } catch {
      return null;
    }
  });

  const kindOptions = $derived(wireKindOptions());
  const routeOptions = $derived([
    { value: 'auto', label: t('Automatic') },
    { value: 'vertical', label: t('Vertical start') },
    { value: 'horizontal', label: t('Horizontal start') }
  ]);
  const isNetworkLink = $derived(['ethernet', 'wifi', 'fiber'].includes(edge.kind));
</script>

{#key revision}
  <div class="space-y-5">
    <section>
      <div class="flex items-start gap-3">
        <span class="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-slate-100 text-slate-600">
          <Icon name="wire" size={24} />
        </span>
        <div class="min-w-0">
          <p class="text-sm font-semibold leading-snug text-slate-900">{t(studio.ui.mode === 'panel' ? 'Panel connection' : 'Diagram connection')}</p>
          <p class="mt-0.5 text-xs text-slate-500">{fromTitle} → {toTitle}</p>
        </div>
      </div>
    </section>

    <section class="border-t border-slate-100 pt-5 mt-5">
      <div class="space-y-3">
        <Field
          label={t('Label')}
          maxlength={150}
          value={edge.label}
          onchange={value => apply(studio.updateEdgeField(edge.id, 'label', value))}
        />
        <div>
          <span class="field-label">{t('Conductor / connection')}</span>
          <Dropdown
            value={edge.kind}
            options={kindOptions}
            onchange={value => apply(studio.updateEdgeField(edge.id, 'kind', String(value)))}
            ariaLabel={t('Conductor / connection')}
          />
        </div>
        {#if edge.kind === 'ac'}
          <p class="hint">
            {t('AC means alternating current. This connection represents a circuit without showing live, neutral and earth separately.')}
          </p>
        {/if}
        {#if isNetworkLink}
          <Field
            label={t('Cable / connection')}
            maxlength={100}
            value={edge.cable}
            onchange={value => apply(studio.updateEdgeField(edge.id, 'cable', value))}
          />
          <Field
            label={t('Link speed')}
            maxlength={100}
            value={edge.speed}
            onchange={value => apply(studio.updateEdgeField(edge.id, 'speed', value))}
          />
        {:else}
          <Field
            label={t('Entered cross-section (mm²)')}
            maxlength={50}
            value={edge.section}
            onchange={value => apply(studio.updateEdgeField(edge.id, 'section', value))}
          />
        {/if}
      </div>
    </section>

    {#if geometry && studio.ui.mode !== 'panel'}
      <section class="border-t border-slate-100 pt-5 mt-5">
        <div class="section-title">
          {t('Connection routing')}
          <span class="rounded-md bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold normal-case tracking-normal text-slate-500">
            {geometry.manual ? t('Custom routing') : t('Automatic routing')}
          </span>
        </div>
        <p class="hint">{t('Drag a handle: ↔ for a vertical segment, ↕ for a horizontal segment.')}</p>
        <p class="hint mt-1">{t('The connection points stay attached to the devices.')}</p>

        {#if !geometry.manual}
          <div class="mt-3 space-y-3">
            <div>
              <span class="field-label">{t('Routing orientation')}</span>
              <Dropdown
                value={edge.route}
                options={routeOptions}
                onchange={value => apply(studio.updateEdgeField(edge.id, 'route', String(value)))}
                ariaLabel={t('Routing orientation')}
              />
            </div>
            <Field
              label={t('Route offset')}
              type="number"
              min={-MAX_COORD}
              max={MAX_COORD}
              step={20}
              value={edge.offset}
              onchange={value => apply(studio.updateEdgeField(edge.id, 'offset', value))}
            />
          </div>
        {/if}

        <div class="mt-3 space-y-2">
          {#each geometry.segments as segment (segment.index)}
            <div class="flex items-end gap-2">
              <div class="min-w-0 flex-1">
                <Field
                  label={t('Segment {number} · {direction}', {
                    number: segment.index + 1,
                    direction: t(segment.axis === 'x' ? 'Vertical' : 'Horizontal')
                  })}
                  type="number"
                  min={-MAX_COORD}
                  max={MAX_COORD}
                  step={studio.project.settings.snap ? 20 : 1}
                  value={segment.value}
                  onchange={value => apply(studio.setRouteTrack(edge.id, segment.index, value))}
                />
              </div>
              <button
                type="button"
                class="btn btn-secondary btn-icon btn-sm mb-0.5"
                title={t('Add a detour')}
                aria-label="{t('Add a detour')} · {t('Segment {number} · {direction}', {
                  number: segment.index + 1,
                  direction: t(segment.axis === 'x' ? 'Vertical' : 'Horizontal')
                })}"
                disabled={segment.length <= 0 || geometry.tracks.length + 4 > MAX_TRACKS}
                onclick={() => apply(studio.addRouteDetour(edge.id, segment.index))}
              >
                <Icon name="plus" size={16} />
              </button>
            </div>
          {/each}
        </div>

        <div class="mt-3 space-y-2">
          <button
            type="button"
            class="btn btn-secondary w-full"
            disabled={!geometry.segments.some(segment => segment.length > 0) || geometry.tracks.length + 4 > MAX_TRACKS}
            onclick={() => apply(studio.addRouteDetour(edge.id))}
          >
            <Icon name="plus" size={16} />
            {t('Add a detour')}
          </button>
          <button type="button" class="btn btn-secondary w-full" onclick={() => studio.resetRoute(edge.id)}>
            <Icon name="rotate" size={16} />
            {t('Reset to automatic routing')}
          </button>
        </div>
      </section>
    {/if}

    <section class="border-t border-slate-100 pt-5 mt-5">
      <p class="hint">
        {fromNode?.label ?? '-'} · {fromPort ? portLabel(fromPort) : '-'}<br />
        ↓<br />
        {toNode?.label ?? '-'} · {toPort ? portLabel(toPort) : '-'}
      </p>
      <button type="button" class="btn btn-danger mt-3 w-full" onclick={() => studio.deleteSelection()}>
        <Icon name="trash" size={16} />
        {t('Delete connection')}
      </button>
    </section>
  </div>
{/key}
