<script lang="ts">
  import { studio } from '../../state/studio.svelte';
  import { t } from '../../i18n.svelte';
  import { CATEGORIES } from '../../data';
  import { availableIconNames, categoryName } from '../../domain/catalog';
  import Dialog from '../Dialog.svelte';
  import Dropdown from '../Dropdown.svelte';
  import Icon from '../Icon.svelte';

  const ICON_LABELS: Record<string, string> = {
    breaker: 'Circuit breaker',
    rcd: 'RCD',
    switch: 'Switch',
    solar: 'Solar panel',
    inverter: 'Inverter',
    battery: 'Battery',
    socket: 'Socket',
    light: 'Lighting',
    home: 'Home',
    appliance: 'Appliance',
    oven: 'Oven',
    cooktop: 'Electric hob',
    dishwasher: 'Dishwasher',
    washer: 'Washing machine',
    dryer: 'Tumble dryer',
    vmc: 'Mechanical ventilation',
    hood: 'Extractor hood',
    heater: 'Heating',
    pellet_stove: 'Pellet stove',
    wood_stove: 'Wood-burning stove',
    speaker: 'Loudspeaker',
    ev: 'EV charging',
    sensor: 'Sensor',
    meter: 'Meter',
    ground: 'Earth',
    box: 'Enclosure',
    router: 'Router',
    ethernet: 'Ethernet switch',
    wifi: 'Wi-Fi',
    nas: 'NAS',
    pc: 'PC',
    printer: 'Printer',
    printer3d: '3D printer'
  };

  let name = $state('');
  let category = $state('custom');
  let icon = $state('box');
  let modules = $state('0');
  let rating = $state('');
  let voltage = $state('');
  let description = $state('');
  let portTop = $state(t('Input'));
  let portBottom = $state(t('Output'));
  let portLeft = $state('');
  let portRight = $state('');
  let error = $state('');
  let nameInput: HTMLInputElement | undefined = $state();

  const categoryOptions = $derived.by(() => [
    { value: 'custom', label: t('My components'), icon: 'box' },
    ...CATEGORIES.map(cat => ({ value: cat.id, label: categoryName(cat), icon: cat.icon }))
  ]);

  const iconOptions = $derived.by(() =>
    availableIconNames().map(id => ({ value: id, label: t(ICON_LABELS[id] ?? id), icon: id }))
  );

  function handleNameInput(event: Event & { currentTarget: HTMLInputElement }): void {
    name = event.currentTarget.value;
    if (error) error = '';
  }

  function handleSubmit(event: SubmitEvent): void {
    event.preventDefault();
    const clean = name.trim();
    if (!clean) {
      error = t('Enter the component name.');
      nameInput?.focus();
      return;
    }
    error = '';
    const id = studio.addCustomComponent({
      name: clean,
      category,
      icon,
      modules: Number(modules) || 0,
      description,
      rating,
      voltage,
      portTop,
      portBottom,
      portLeft,
      portRight
    });
    if (id) studio.closeDialog();
  }
</script>

<Dialog open={true} title={t('Create your component')} eyebrow={t('Library')} size="md" onclose={() => studio.closeDialog()}>
  <form id="custom-component-form" class="space-y-5" onsubmit={handleSubmit}>
    <p class="hint text-[13px]">
      {t('Add an item missing from the catalogue. It is saved with your project.')}
    </p>

    <div class="grid gap-4 sm:grid-cols-2">
      <label class="block sm:col-span-2">
        <span class="field-label">
          {t('Component name')}
          <span class="text-rose-500" aria-hidden="true">*</span>
        </span>
        <input
          bind:this={nameInput}
          class="input {error ? 'border-rose-300 focus:border-rose-400 focus:ring-rose-500/15' : ''}"
          type="text"
          value={name}
          oninput={handleNameInput}
          maxlength="120"
          placeholder={t('e.g. My hybrid inverter')}
          autocomplete="off"
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? 'custom-name-error' : undefined}
        />
        {#if error}
          <span id="custom-name-error" class="mt-1.5 block text-xs text-rose-600" role="alert">{error}</span>
        {/if}
      </label>

      <div>
        <span class="field-label">{t('Category')}</span>
        <Dropdown
          value={category}
          options={categoryOptions}
          onchange={value => (category = String(value))}
          ariaLabel={t('Category')}
        />
      </div>
      <div>
        <span class="field-label">{t('Icon')}</span>
        <Dropdown value={icon} options={iconOptions} onchange={value => (icon = String(value))} ariaLabel={t('Icon')} />
      </div>

      <label class="block">
        <span class="field-label">{t('DIN width (0 = not on board)')}</span>
        <input
          class="input"
          type="number"
          min="0"
          max="72"
          step="0.5"
          value={modules}
          oninput={event => (modules = event.currentTarget.value)}
          inputmode="decimal"
        />
      </label>
      <label class="block">
        <span class="field-label">{t('Example current rating (A)')}</span>
        <input class="input" type="text" bind:value={rating} maxlength="100" autocomplete="off" />
      </label>
      <label class="block">
        <span class="field-label">{t('Entered voltage')}</span>
        <input class="input" type="text" bind:value={voltage} maxlength="100" autocomplete="off" />
      </label>
      <label class="block sm:col-span-2">
        <span class="field-label">{t('Description')}</span>
        <textarea class="input min-h-[70px] resize-y" rows="2" maxlength="500" bind:value={description}></textarea>
      </label>
    </div>

    <div class="rounded-2xl border border-slate-200/80 bg-slate-50/60 p-4">
      <h3 class="section-title">{t('Symbol terminals')}</h3>
      <p class="hint mb-3">{t('Two terminals are always included. Side terminals are optional.')}</p>
      <div class="grid gap-3 sm:grid-cols-2">
        <label class="block">
          <span class="field-label">{t('Top')}</span>
          <input class="input" type="text" bind:value={portTop} maxlength="50" />
        </label>
        <label class="block">
          <span class="field-label">{t('Bottom')}</span>
          <input class="input" type="text" bind:value={portBottom} maxlength="50" />
        </label>
        <label class="block">
          <span class="field-label">{t('Left (optional)')}</span>
          <input class="input" type="text" bind:value={portLeft} maxlength="50" />
        </label>
        <label class="block">
          <span class="field-label">{t('Right (optional)')}</span>
          <input class="input" type="text" bind:value={portRight} maxlength="50" />
        </label>
      </div>
    </div>
  </form>

  {#snippet footer()}
    <button type="button" class="btn btn-secondary" onclick={() => studio.closeDialog()}>
      {t('Cancel')}
    </button>
    <button type="submit" form="custom-component-form" class="btn btn-primary">
      <Icon name="plus" size={15} />
      {t('Create component')}
    </button>
  {/snippet}
</Dialog>
