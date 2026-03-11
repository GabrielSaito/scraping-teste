/** Tipos compartilhados entre componentes */

export interface MatchResult {
    id: string;
    league: string;
    homeTeam: string;
    awayTeam: string;
    homeScore: number;
    awayScore: number;
    scheduledAt: string;
    finished: boolean;
    market: Market | null;
}

export type Market =
    | 'over_2_5'
    | 'under_2_5'
    | 'btts_yes'
    | 'btts_no'
    | 'exact_score';

export interface PatternAlert {
    id: string;
    type: string;
    league: string;
    message: string;
    streakCount: number;
    createdAt: string;
}

/** Célula no Grid 24h */
export interface GridCell {
    hour: number;       // 0–23
    minute: number;     // 1, 4, 7, 10 …
    match: MatchResult | null;
    won: boolean | null; // null = sem resultado ainda
    score: string;
}
