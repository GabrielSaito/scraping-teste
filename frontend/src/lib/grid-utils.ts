import type { MatchResult, GridCell } from './types';

/** Minutos disponíveis a cada 3 min: 01, 04, 07, 10 … 58 */
export const MINUTE_COLUMNS = Array.from({ length: 20 }, (_, i) => i * 3 + 1);

/** Horas do dia */
export const HOURS = Array.from({ length: 24 }, (_, i) => i);

/**
 * Transforma um array plano de MatchResults em uma matriz 24×20
 * para o componente Grid.
 */
export function buildGrid(matches: MatchResult[]): GridCell[][] {
    const grid: GridCell[][] = HOURS.map((hour) =>
        MINUTE_COLUMNS.map((minute) => ({
            hour,
            minute,
            match: null,
            won: null,
            score: '–',
        })),
    );

    for (const m of matches) {
        const d = new Date(m.scheduledAt);
        const hour = d.getHours();
        const min = d.getMinutes();

        // Encontra a coluna mais próxima
        const colIdx = MINUTE_COLUMNS.findIndex(
            (col) => Math.abs(col - min) <= 1,
        );
        if (colIdx < 0) continue;

        const total = m.homeScore + m.awayScore;

        grid[hour][colIdx] = {
            hour,
            minute: MINUTE_COLUMNS[colIdx],
            match: m,
            won: m.finished ? total >= 2 : null, // verde se >= 2 gols
            score: m.finished ? `${m.homeScore}-${m.awayScore}` : '…',
        };
    }

    return grid;
}

/** Filtra matches por mercado */
export function filterByMarket(
    matches: MatchResult[],
    market: string,
): MatchResult[] {
    if (!market || market === 'all') return matches;
    return matches.filter((m) => m.market === market);
}
