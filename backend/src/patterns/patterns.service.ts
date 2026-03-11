import { Injectable, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { PatternAlert, AlertType } from './entities/pattern-alert.entity';
import { MatchResult } from '../results/entities/match-result.entity';
import { ResultsService } from '../results/results.service';
import { EventsGateway } from '../events/events.gateway';

@Injectable()
export class PatternsService {
    private readonly logger = new Logger(PatternsService.name);

    /** Quantidade de jogos consecutivos para disparar alerta */
    private readonly STREAK_THRESHOLD = 4;

    constructor(
        @InjectRepository(PatternAlert)
        private readonly alertRepo: Repository<PatternAlert>,
        private readonly resultsService: ResultsService,
        private readonly events: EventsGateway,
    ) { }

    /**
     * Chamado após cada jogo finalizado — roda todas as verificações de padrão.
     */
    async analyzeAfterMatch(match: MatchResult): Promise<void> {
        const lastGames = await this.resultsService.getLastGames(
            match.league,
            this.STREAK_THRESHOLD + 1,
        );

        if (lastGames.length < this.STREAK_THRESHOLD) return;

        const recent = lastGames.slice(0, this.STREAK_THRESHOLD);

        await Promise.all([
            this.checkUnderStreak(recent, match.league),
            this.checkOverStreak(recent, match.league),
            this.checkBttsStreak(recent, match.league),
            this.checkGale(recent, match.league),
        ]);
    }

    // ── Under 2.5 streak ──────────────────────────────
    private async checkUnderStreak(games: MatchResult[], league: string) {
        const allUnder = games.every((g) => g.homeScore + g.awayScore < 3);
        if (!allUnder) return;

        const alert = await this.createAlert({
            type: AlertType.STREAK_UNDER,
            league,
            message: `🔴 ALERTA: ${games.length} jogos Under 2.5 seguidos em ${league}! Possível entrada em Over.`,
            streakCount: games.length,
            meta: { scores: games.map((g) => `${g.homeScore}-${g.awayScore}`) },
        });

        this.events.emitAlert(alert);
    }

    // ── Over 2.5 streak ───────────────────────────────
    private async checkOverStreak(games: MatchResult[], league: string) {
        const allOver = games.every((g) => g.homeScore + g.awayScore >= 3);
        if (!allOver) return;

        const alert = await this.createAlert({
            type: AlertType.STREAK_OVER,
            league,
            message: `🟢 ALERTA: ${games.length} jogos Over 2.5 seguidos em ${league}! Possível entrada em Under.`,
            streakCount: games.length,
            meta: { scores: games.map((g) => `${g.homeScore}-${g.awayScore}`) },
        });

        this.events.emitAlert(alert);
    }

    // ── BTTS (Ambas Marcam) streak ─────────────────────
    private async checkBttsStreak(games: MatchResult[], league: string) {
        const allBtts = games.every((g) => g.homeScore > 0 && g.awayScore > 0);
        if (!allBtts) return;

        const alert = await this.createAlert({
            type: AlertType.STREAK_BTTS,
            league,
            message: `⚽ ALERTA: ${games.length} jogos com Ambas Marcam em ${league}!`,
            streakCount: games.length,
            meta: { scores: games.map((g) => `${g.homeScore}-${g.awayScore}`) },
        });

        this.events.emitAlert(alert);
    }

    // ── Gale (mesmo placar exato N vezes) ──────────────
    private async checkGale(games: MatchResult[], league: string) {
        const firstScore = `${games[0].homeScore}-${games[0].awayScore}`;
        const allSame = games.every(
            (g) => `${g.homeScore}-${g.awayScore}` === firstScore,
        );
        if (!allSame) return;

        const alert = await this.createAlert({
            type: AlertType.GALE,
            league,
            message: `🎯 GALE: Placar ${firstScore} se repetiu ${games.length}x em ${league}!`,
            streakCount: games.length,
            meta: { exactScore: firstScore },
        });

        this.events.emitAlert(alert);
    }

    private async createAlert(
        data: Partial<PatternAlert>,
    ): Promise<PatternAlert> {
        this.logger.warn(data.message);
        const alert = this.alertRepo.create(data);
        return this.alertRepo.save(alert);
    }
}
