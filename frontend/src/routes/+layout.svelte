<script lang="ts">
  import '../app.css';
  import { onMount, onDestroy } from 'svelte';
  import { initSocket, destroySocket, connected } from '$lib/socket';

  onMount(() => {
    initSocket();
  });

  onDestroy(() => {
    destroySocket();
  });
</script>

<div class="min-h-screen bg-surface-900">
  <!-- Header -->
  <header class="sticky top-0 z-50 border-b border-gray-800 bg-surface-900/95 backdrop-blur-sm">
    <div class="mx-auto flex max-w-screen-2xl items-center justify-between px-4 py-3">
      <div class="flex items-center gap-3">
        <span class="text-xl font-bold text-white">⚽ VirtualBet</span>
        <span class="text-xs text-gray-500">Análise em Tempo Real</span>
      </div>

      <div class="flex items-center gap-2">
        <span
          class="inline-block h-2 w-2 rounded-full {$connected ? 'bg-green-500' : 'bg-red-500'}"
        />
        <span class="text-xs text-gray-400">
          {$connected ? 'Conectado' : 'Desconectado'}
        </span>
      </div>
    </div>
  </header>

  <!-- Page content -->
  <main class="mx-auto max-w-screen-2xl px-4 py-6">
    <slot />
  </main>
</div>
