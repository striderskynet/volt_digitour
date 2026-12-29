<script lang="ts">
  let {
    label,
    value,
    onchange,
    type = 'text',
    min,
    max,
    step,
    placeholder = '',
    maxlength,
    textarea = false,
    rows = 3,
    inputmode,
    hint = '',
    mono = false,
    disabled = false
  }: {
    label: string;
    value: string | number;
    onchange: (value: string) => boolean | void;
    type?: 'text' | 'number' | 'color';
    min?: number;
    max?: number;
    step?: number;
    placeholder?: string;
    maxlength?: number;
    textarea?: boolean;
    rows?: number;
    inputmode?: 'numeric' | 'decimal' | 'text';
    hint?: string;
    mono?: boolean;
    disabled?: boolean;
  } = $props();

  function handleChange(event: Event): void {
    const target = event.currentTarget as HTMLInputElement | HTMLTextAreaElement;
    // A rejected edit puts the last stored value back in the field.
    if (onchange(target.value) === false) target.value = String(value ?? '');
  }
</script>

<label class="block">
  <span class="field-label">{label}</span>
  {#if textarea}
    <textarea
      class="input resize-y {mono ? 'font-mono' : ''}"
      rows={rows}
      {placeholder}
      {maxlength}
      {disabled}
      value={String(value ?? '')}
      onchange={handleChange}
    ></textarea>
  {:else}
    <input
      class="input {type === 'color' ? 'h-9 p-1' : ''} {type === 'number' ? 'tabular-nums' : ''} {mono ? 'font-mono' : ''}"
      {type}
      {min}
      {max}
      {step}
      {placeholder}
      {maxlength}
      {inputmode}
      {disabled}
      value={String(value ?? '')}
      onchange={handleChange}
    />
  {/if}
  {#if hint}
    <span class="hint mt-1 block">{hint}</span>
  {/if}
</label>
