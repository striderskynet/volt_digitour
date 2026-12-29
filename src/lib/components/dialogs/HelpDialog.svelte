<script lang="ts">
  import { studio } from '../../state/studio.svelte';
  import { t } from '../../i18n.svelte';
  import Dialog from '../Dialog.svelte';
  import Icon from '../Icon.svelte';

  const sections = $derived([
    {
      title: t('1. Build your diagram'),
      paragraphs: [
        t('Click a catalogue component or drag it onto the diagram. Search by name, choose a category and use the star to save favourites.'),
        t('Use zones to organise rooms and notes to add explanations. Edit each component’s specifications in the inspector.')
      ]
    },
    {
      title: t('2. Draw connections'),
      paragraphs: [
        t('Click a component’s small terminal, then another terminal. Or use “Connect to another item” in the inspector.'),
        t('Select a connection to set its conductor, entered cross-section, label and route. Crossing lines do not create a junction.')
      ]
    },
    {
      title: t('3. Arrange the distribution board'),
      paragraphs: [
        t('Board view uses the same devices. Drag them onto the rails: occupied slots cannot overlap.'),
        t('You can change the module width and number of rows. Removing a device from a rail keeps it in the diagram.')
      ]
    },
    {
      title: t('4. Save your work'),
      paragraphs: [
        t('Your project is saved automatically in this browser. “Save” also downloads a JSON file that you can reopen from “My projects” or “Import JSON”.'),
        t('The More menu offers SVG, PNG and CSV exports, the HTML report and A4 printing. The “My projects” button lets you reopen, duplicate or delete your local projects.')
      ]
    }
  ]);

  const shortcuts = $derived([
    { keys: 'V', label: t('Select and move') },
    { keys: t('H / Space'), label: t('Pan the view') },
    { keys: 'C / W', label: t('Create a connection') },
    { keys: 'N', label: t('Add a note') },
    { keys: 'Z', label: t('Draw an area') },
    { keys: t('Mouse wheel'), label: t('Zoom around the pointer') },
    { keys: '0 / F', label: t('Fit to view') },
    { keys: 'Ctrl / ⌘ + Z', label: t('Undo last action') },
    { keys: t('Ctrl / ⌘ + Shift + Z'), label: t('Redo') },
    { keys: 'Ctrl / ⌘ + S', label: t('Save project') },
    { keys: 'Ctrl / ⌘ + D', label: t('Duplicate selection') },
    { keys: t('Delete'), label: t('Delete selection') },
    { keys: '?', label: t('Help and keyboard shortcuts') }
  ]);
</script>

<Dialog
  open={true}
  title={t('Welcome to Volt Studio')}
  eyebrow={t('Help')}
  size="lg"
  onclose={() => studio.closeDialog()}
>
  <div class="space-y-5">
    <div class="flex items-start gap-3 rounded-2xl border border-blue-100 bg-blue-50/60 p-4 sm:p-5">
      <span class="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-white text-blue-600 shadow-xs ring-1 ring-blue-100">
        <Icon name="bolt" size={24} />
      </span>
      <div class="min-w-0">
        <h3 class="text-[15px] font-semibold text-slate-900">{t('Your installation, made simple.')}</h3>
        <p class="mt-1 text-[13px] leading-relaxed text-slate-600">
          {t('A local application with no account or server. Your projects stay in this browser.')}
        </p>
      </div>
    </div>

    <div class="grid gap-3 sm:grid-cols-2">
      {#each sections as section (section.title)}
        <section class="rounded-2xl border border-slate-200/80 bg-white p-4">
          <h3 class="text-[13px] font-semibold text-slate-900">{section.title}</h3>
          {#each section.paragraphs as paragraph (paragraph)}
            <p class="mt-2 text-xs leading-relaxed text-slate-600">{paragraph}</p>
          {/each}
        </section>
      {/each}
    </div>

    <section>
      <h3 class="section-title">{t('Keyboard shortcuts')}</h3>
      <div class="grid gap-x-5 gap-y-2 rounded-2xl border border-slate-200/80 bg-slate-50/60 p-4 sm:grid-cols-2">
        {#each shortcuts as shortcut (shortcut.keys)}
          <div class="flex items-center justify-between gap-3 text-xs text-slate-600">
            <span>{shortcut.label}</span>
            <kbd class="inline-flex min-w-7 shrink-0 items-center justify-center rounded-md border border-slate-200 bg-white px-1.5 py-0.5 font-mono text-[11px] font-semibold text-slate-600 shadow-xs">{shortcut.keys}</kbd>
          </div>
        {/each}
      </div>
    </section>
  </div>

  {#snippet footer()}
    <button type="button" class="btn btn-primary" onclick={() => studio.closeDialog()}>{t('Close')}</button>
  {/snippet}
</Dialog>
