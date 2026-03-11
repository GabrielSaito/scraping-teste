<script lang="ts">
  import type { GridCell } from '$lib/types';

  export let grid: GridCell[][] = [];
  export let minuteColumns: number[] = [];

  function cellColor(cell: GridCell): string {
    if (cell.won === null) return 'bg-surface-700 border-gray-700';
    return cell.won
      ? 'bg-green-600/80 border-green-500'
      : 'bg-red-600/80 border-red-500';
  }

  function cellTitle(cell: GridCell): string {
    if (!cell.match) return `${String(cell.hour).padStart(2, '0')}:${String(cell.minute).padStart(2, '0')} — Sem dados`;
    return `${cell.match.homeTeam} ${cell.match.homeScore} x ${cell.match.awayScore} ${cell.match.awayTeam}\n${cell.match.league}`;
  }
</script>

<div class="overflow-x-auto rounded-lg border border-gray-800 bg-surface-800 p-3">
  <h2 class="mb-3 text-sm font-semibold text-gray-300 uppercase tracking-wider">
    Grid 24h — Resultados ao Vivo
  </h2>

  <div class="min-w-[860px]">
    <!-- Header com minutos -->
    <div class="flex gap-[2px] mb-[2px]">
      <div class="w-10 shrink-0 text-[9px] text-gray-500 flex items-center justify-center">
        Hora
      </div>
      {#each minuteColumns as min}
        <div class="w-9 h-6 shrink-0 flex items-center justify-center text-[9px] text-gray-500 font-semibold">
          :{String(min).padStart(2, '0')}
        </div>
      {/each}
    </div>

    <!-- Linhas (horas) -->
    {#each grid as row, hourIdx}
      <div class="flex gap-[2px] mb-[2px]">
        <!-- Label da hora -->
        <div class="w-10 shrink-0 flex items-center justify-center text-[10px] text-gray-400 font-bold">
          {String(hourIdx).padStart(2, '0')}h
        </div>

        {#each row as cell}
          <div
            class="w-9 h-8 shrink-0 flex items-center justify-center rounded-sm border text-[9px] font-bold transition-colors duration-300 cursor-default {cellColor(cell)}"
            title={cellTitle(cell)}
          >
            {cell.score}
          </div>
        {/each}
      </div>
    {/each}
  </div>

  <!-- Legenda -->
  <div class="mt-3 flex items-center gap-4 text-[10px] text-gray-400">
    <div class="flex items-center gap-1">
      <span class="inline-block h-3 w-3 rounded-sm bg-green-600/80" />
      Green (≥ 2 gols)
    </div>
    <div class="flex items-center gap-1">
      <span class="inline-block h-3 w-3 rounded-sm bg-red-600/80" />
      Red (&lt; 2 gols)
    </div>
    <div class="flex items-center gap-1">
      <span class="inline-block h-3 w-3 rounded-sm bg-surface-700" />
      Aguardando
    </div>
  </div>
</div>
