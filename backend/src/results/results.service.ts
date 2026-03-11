import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, Between } from 'typeorm';
import { MatchResult, Market } from './entities/match-result.entity';

@Injectable()
export class ResultsService {
    constructor(
        @InjectRepository(MatchResult)
        private readonly repo: Repository<MatchResult>,
    ) { }

    /** Salva ou atualiza um resultado (upsert por homeTeam+awayTeam+scheduledAt) */
    async upsert(data: Partial<MatchResult>): Promise<MatchResult> {
        // Computa o mercado
        if (data.homeScore !== undefined && data.awayScore !== undefined) {
            const total = data.homeScore + data.awayScore;
            data.market = total > 2 ? Market.OVER_2_5 : Market.UNDER_2_5;
            if (data.homeScore > 0 && data.awayScore > 0) {
                data.market = Market.BTTS_YES;
            }
        }

        const existing = await this.repo.findOne({
            where: {
                homeTeam: data.homeTeam,
                awayTeam: data.awayTeam,
                scheduledAt: data.scheduledAt,
            },
        });

        if (existing) {
            Object.assign(existing, data);
            return this.repo.save(existing);
        }

        return this.repo.save(this.repo.create(data));
    }

    /** Retorna resultados de hoje para o Grid (24h) */
    async getTodayGrid(league?: string): Promise<MatchResult[]> {
        const start = new Date();
        start.setHours(0, 0, 0, 0);
        const end = new Date();
        end.setHours(23, 59, 59, 999);

        const where: any = { scheduledAt: Between(start, end) };
        if (league) where.league = league;

        return this.repo.find({ where, order: { scheduledAt: 'ASC' } });
    }

    /** Últimos N jogos de uma liga (para Pattern Engine) */
    async getLastGames(league: string, count = 10): Promise<MatchResult[]> {
        return this.repo.find({
            where: { league, finished: true },
            order: { scheduledAt: 'DESC' },
            take: count,
        });
    }

    /** Ligas disponíveis */
    async getLeagues(): Promise<string[]> {
        const raw = await this.repo
            .createQueryBuilder('m')
            .select('DISTINCT m.league', 'league')
            .getRawMany();
        return raw.map((r) => r.league);
    }
}
