import { Injectable, OnModuleInit, OnModuleDestroy, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import Redis from 'ioredis';
import { MatchResult } from '../results/entities/match-result.entity';

@Injectable()
export class RedisCacheService implements OnModuleInit, OnModuleDestroy {
    private redis: Redis;
    private readonly logger = new Logger(RedisCacheService.name);

    /** TTL do Grid diário: 24h */
    private readonly GRID_TTL = 60 * 60 * 24;

    constructor(private readonly config: ConfigService) { }

    onModuleInit() {
        this.redis = new Redis({
            host: this.config.get('REDIS_HOST', 'localhost'),
            port: this.config.get<number>('REDIS_PORT', 6379),
            maxRetriesPerRequest: 3,
        });
        this.redis.on('error', (err) => this.logger.error('Redis error', err));
    }

    onModuleDestroy() {
        this.redis?.disconnect();
    }

    // ─────────────────────────────────────────────────────
    //  Grid Cache — usado pelo frontend para carga inicial
    // ─────────────────────────────────────────────────────

    private gridKey(date?: string): string {
        const d = date || new Date().toISOString().slice(0, 10); // YYYY-MM-DD
        return `grid:${d}`;
    }

    /** Adiciona/atualiza uma partida no hash do Grid do dia */
    async updateGridCache(match: MatchResult): Promise<void> {
        const key = this.gridKey();
        const field = `${match.league}:${match.scheduledAt.toISOString()}`;
        await this.redis.hset(key, field, JSON.stringify(match));
        await this.redis.expire(key, this.GRID_TTL);
    }

    /** Retorna todo o Grid do dia como array */
    async getGridCache(date?: string): Promise<MatchResult[]> {
        const key = this.gridKey(date);
        const all = await this.redis.hgetall(key);
        return Object.values(all).map((v) => JSON.parse(v));
    }

    // ─────────────────────────────────────────────────────
    //  Genérico
    // ─────────────────────────────────────────────────────

    async get(key: string): Promise<string | null> {
        return this.redis.get(key);
    }

    async set(key: string, value: string, ttl?: number): Promise<void> {
        if (ttl) {
            await this.redis.set(key, value, 'EX', ttl);
        } else {
            await this.redis.set(key, value);
        }
    }
}
