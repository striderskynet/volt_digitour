<script lang="ts">
  import { iconPath } from '../data';

  let { name, size = 20, class: className = '', strokeWidth = 1.7 }: {
    name: string;
    size?: number;
    class?: string;
    strokeWidth?: number;
  } = $props();
</script>

<svg
  width={size}
  height={size}
  viewBox="0 0 24 24"
  fill="none"
  stroke="currentColor"
  stroke-width={strokeWidth}
  stroke-linecap="round"
  stroke-linejoin="round"
  class="shrink-0 {className}"
  aria-hidden="true"
>
  {@html iconPath(name)}
</svg>
