<script lang="ts">
  import type { PatternAlert } from '$lib/types';
  import { AlertTriangle, TrendingUp, Target, Zap } from 'lucide-svelte';

  export let alerts: PatternAlert[] = [];

  function iconForType(type: string) {
    switch (type) {
      case 'gale':        return Target;
      case 'streak_over': return TrendingUp;
      case 'streak_btts': return Zap;
      default:            return AlertTriangle;
    }
  }

  function badgeColor(type: string): string {
    switch (type) {
      case 'gale':         return 'bg-yellow-500/20 text-yellow-400';
      case 'streak_over':  return 'bg-green-500/20 text-green-400';
      case 'streak_under': return 'bg-red-500/20 text-red-400';
      case 'streak_btts':  return 'bg-blue-500/20 text-blue-400';
      default:             return 'bg-gray-500/20 text-gray-400';
    }
  }

  function timeAgo(dateStr: string): string {
    const diff = Date.now() - new Date(dateStr).getTime();
    const mins = Math.floor(diff / 60000);
    if (mins < 1) return 'agora';
    if (mins < 60) return `${mins}m atrás`;
    return `${Math.floor(mins / 60)}h atrás`;
  }
</script>

<div class="rounded-lg border border-gray-800 bg-surface-800 p-3">
  <h2 class="mb-3 text-sm font-semibold text-gray-300 uppercase tracking-wider flex items-center gap-2">
    <AlertTriangle class="h-4 w-4 text-yellow-400" />
    Alertas de Padrão
  </h2>

  {#if alerts.length === 0}
    <p class="py-8 text-center text-xs text-gray-500">
      Nenhum alerta ainda. Padrões serão detectados automaticamente.
    </p>
  {:else}
    <div class="space-y-2 max-h-[600px] overflow-y-auto pr-1">
      {#each alerts as alert (alert.id)}
        <div class="rounded-md border border-gray-700/50 bg-surface-700/50 p-3 transition-all hover:border-gray-600">
          <div class="flex items-start gap-2">
            <svelte:component this={iconForType(alert.type)} class="mt-0.5 h-4 w-4 shrink-0 text-yellow-400" />
            <div class="min-w-0 flex-1">
              <p class="text-xs leading-relaxed text-gray-200">
                {alert.message}
              </p>
              <div class="mt-2 flex items-center gap-2">
                <span class="inline-block rounded-full px-2 py-0.5 text-[10px] font-semibold {badgeColor(alert.type)}">
                  {alert.type.replace('_', ' ').toUpperCase()}
                </span>
                <span class="text-[10px] text-gray-500">
                  {alert.league}
                </span>
                <span class="ml-auto text-[10px] text-gray-600">
                  {timeAgo(alert.createdAt)}
                </span>
              </div>
            </div>
          </div>
        </div>
      {/each}
    </div>
  {/if}
</div>
