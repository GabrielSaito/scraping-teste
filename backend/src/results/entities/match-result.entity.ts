import {
    Entity,
    PrimaryGeneratedColumn,
    Column,
    CreateDateColumn,
    Index,
} from 'typeorm';

export enum Market {
    OVER_2_5 = 'over_2_5',
    UNDER_2_5 = 'under_2_5',
    BTTS_YES = 'btts_yes',
    BTTS_NO = 'btts_no',
    EXACT_SCORE = 'exact_score',
}

@Entity('match_results')
@Index(['league', 'scheduledAt'])
@Index(['scheduledAt'])
export class MatchResult {
    @PrimaryGeneratedColumn('uuid')
    id: string;

    /** Liga / competição — ex: "Euro Cup", "Premier Virtual" */
    @Column()
    league: string;

    @Column()
    homeTeam: string;

    @Column()
    awayTeam: string;

    @Column({ type: 'smallint', default: 0 })
    homeScore: number;

    @Column({ type: 'smallint', default: 0 })
    awayScore: number;

    /** Horário programado da partida (hora cheia + minuto offset) */
    @Column({ type: 'timestamptz' })
    scheduledAt: Date;

    /** true = resultado já finalizado */
    @Column({ default: false })
    finished: boolean;

    /** Mercado principal computado */
    @Column({ type: 'enum', enum: Market, nullable: true })
    market: Market;

    /** JSON bruto retornado pelo scraper (backup) */
    @Column({ type: 'jsonb', nullable: true })
    rawPayload: Record<string, any>;

    @CreateDateColumn()
    createdAt: Date;
}
