<script lang="ts">
  import { onMount } from 'svelte';
  import { results, alerts } from '$lib/socket';
  import { fetchGrid, fetchLeagues } from '$lib/api';
  import { buildGrid, filterByMarket, MINUTE_COLUMNS } from '$lib/grid-utils';
  import type { GridCell, MatchResult, PatternAlert } from '$lib/types';
  import Grid from '$lib/components/Grid.svelte';
  import AlertPanel from '$lib/components/AlertPanel.svelte';
  import Filters from '$lib/components/Filters.svelte';

  let leagues: string[] = [];
  let selectedLeague = '';
  let selectedMarket = 'all';
  let grid: GridCell[][] = [];
  let loading = true;

  // Reativo: recalcula grid quando results ou filtros mudam
  $: {
    const filtered = filterByMarket($results, selectedMarket);
    grid = buildGrid(
      selectedLeague
        ? filtered.filter((m) => m.league === selectedLeague)
        : filtered,
    );
  }

  onMount(async () => {
    try {
      const [gridData, leagueList] = await Promise.all([
        fetchGrid(),
        fetchLeagues(),
      ]);
      results.set(gridData);
      leagues = leagueList;
    } catch (e) {
      console.error('Erro ao carregar dados iniciais', e);
    } finally {
      loading = false;
    }
  });

  function onLeagueChange(league: string) {
    selectedLeague = league;
  }

  function onMarketChange(market: string) {
    selectedMarket = market;
  }
</script>

<svelte:head>
  <title>Dashboard — VirtualBet</title>
</svelte:head>

<div class="space-y-6">
  <!-- Filtros -->
  <Filters
    {leagues}
    {selectedLeague}
    {selectedMarket}
    on:leagueChange={(e) => onLeagueChange(e.detail)}
    on:marketChange={(e) => onMarketChange(e.detail)}
  />

  {#if loading}
    <div class="flex items-center justify-center py-20">
      <div class="h-8 w-8 animate-spin rounded-full border-2 border-blue-500 border-t-transparent" />
      <span class="ml-3 text-gray-400">Carregando dados...</span>
    </div>
  {:else}
    <div class="grid grid-cols-1 gap-6 xl:grid-cols-[1fr_320px]">
      <!-- Grid 24h principal -->
      <Grid {grid} minuteColumns={MINUTE_COLUMNS} />

      <!-- Painel de Alertas -->
      <AlertPanel alerts={$alerts} />
    </div>
  {/if}
</div>
