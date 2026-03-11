import {
    Entity,
    PrimaryGeneratedColumn,
    Column,
    CreateDateColumn,
} from 'typeorm';

export enum AlertType {
    GALE = 'gale',
    STREAK_UNDER = 'streak_under',
    STREAK_OVER = 'streak_over',
    STREAK_BTTS = 'streak_btts',
    CUSTOM = 'custom',
}

@Entity('pattern_alerts')
export class PatternAlert {
    @PrimaryGeneratedColumn('uuid')
    id: string;

    @Column({ type: 'enum', enum: AlertType })
    type: AlertType;

    @Column()
    league: string;

    @Column()
    message: string;

    /** Quantidade de jogos consecutivos que compõem o padrão */
    @Column({ type: 'smallint', default: 0 })
    streakCount: number;

    @Column({ type: 'jsonb', nullable: true })
    meta: Record<string, any>;

    @CreateDateColumn()
    createdAt: Date;
}
