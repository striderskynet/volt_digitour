<script lang="ts">
  import { studio } from '../state/studio.svelte';
  import TemplateDialog from './dialogs/TemplateDialog.svelte';
  import ProjectsDialog from './dialogs/ProjectsDialog.svelte';
  import CustomComponentDialog from './dialogs/CustomComponentDialog.svelte';
  import ConnectionDialog from './dialogs/ConnectionDialog.svelte';
  import HelpDialog from './dialogs/HelpDialog.svelte';
  import PrintDialog from './dialogs/PrintDialog.svelte';
</script>

{#if studio.dialog?.name === 'templates'}
  <TemplateDialog />
{:else if studio.dialog?.name === 'projects'}
  <ProjectsDialog />
{:else if studio.dialog?.name === 'custom'}
  <CustomComponentDialog />
{:else if studio.dialog?.name === 'connect'}
  <ConnectionDialog />
{:else if studio.dialog?.name === 'help'}
  <HelpDialog />
{:else if studio.dialog?.name === 'print'}
  <PrintDialog />
{/if}
