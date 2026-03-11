<script lang="ts">
  import { createEventDispatcher } from 'svelte';
  import { Filter, Trophy, BarChart3 } from 'lucide-svelte';

  export let leagues: string[] = [];
  export let selectedLeague = '';
  export let selectedMarket = 'all';

  const dispatch = createEventDispatcher<{
    leagueChange: string;
    marketChange: string;
  }>();

  const markets = [
    { value: 'all',        label: 'Todos' },
    { value: 'over_2_5',   label: 'Over 2.5' },
    { value: 'under_2_5',  label: 'Under 2.5' },
    { value: 'btts_yes',   label: 'Ambas Marcam' },
    { value: 'btts_no',    label: 'Ambas Não Marcam' },
    { value: 'exact_score', label: 'Placar Exato' },
  ];
</script>

<div class="flex flex-wrap items-center gap-4 rounded-lg border border-gray-800 bg-surface-800 px-4 py-3">
  <!-- Liga -->
  <div class="flex items-center gap-2">
    <Trophy class="h-4 w-4 text-yellow-400" />
    <label for="league" class="text-xs text-gray-400">Liga</label>
    <select
      id="league"
      class="rounded-md border border-gray-700 bg-surface-700 px-3 py-1.5 text-xs text-gray-200 outline-none focus:border-blue-500"
      value={selectedLeague}
      on:change={(e) => dispatch('leagueChange', e.currentTarget.value)}
    >
      <option value="">Todas as Ligas</option>
      {#each leagues as league}
        <option value={league}>{league}</option>
      {/each}
    </select>
  </div>

  <!-- Mercado -->
  <div class="flex items-center gap-2">
    <BarChart3 class="h-4 w-4 text-blue-400" />
    <label for="market" class="text-xs text-gray-400">Mercado</label>
    <select
      id="market"
      class="rounded-md border border-gray-700 bg-surface-700 px-3 py-1.5 text-xs text-gray-200 outline-none focus:border-blue-500"
      value={selectedMarket}
      on:change={(e) => dispatch('marketChange', e.currentTarget.value)}
    >
      {#each markets as m}
        <option value={m.value}>{m.label}</option>
      {/each}
    </select>
  </div>

  <!-- Indicador de filtro ativo -->
  {#if selectedLeague || selectedMarket !== 'all'}
    <div class="ml-auto flex items-center gap-1 text-[10px] text-blue-400">
      <Filter class="h-3 w-3" />
      Filtro ativo
    </div>
  {/if}
</div>
