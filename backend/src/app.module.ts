import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { TypeOrmModule } from '@nestjs/typeorm';
import { BullModule } from '@nestjs/bullmq';
import { ScheduleModule } from '@nestjs/schedule';

import { CrawlerModule } from './crawler/crawler.module';
import { ResultsModule } from './results/results.module';
import { PatternsModule } from './patterns/patterns.module';
import { EventsModule } from './events/events.module';
import { CacheModule } from './cache/cache.module';

@Module({
    imports: [
        // ── Config (.env) ────────────────────────
        ConfigModule.forRoot({ isGlobal: true }),

        // ── PostgreSQL ───────────────────────────
        TypeOrmModule.forRootAsync({
            inject: [ConfigService],
            useFactory: (cfg: ConfigService) => ({
                type: 'postgres',
                host: cfg.get('DB_HOST', 'localhost'),
                port: cfg.get<number>('DB_PORT', 5432),
                username: cfg.get('DB_USER', 'postgres'),
                password: cfg.get('DB_PASS', 'postgres'),
                database: cfg.get('DB_NAME', 'apostas_db'),
                autoLoadEntities: true,
                synchronize: true, // desabilitar em prod
            }),
        }),

        // ── BullMQ (Redis-backed job queue) ──────
        BullModule.forRootAsync({
            inject: [ConfigService],
            useFactory: (cfg: ConfigService) => ({
                connection: {
                    host: cfg.get('REDIS_HOST', 'localhost'),
                    port: cfg.get<number>('REDIS_PORT', 6379),
                },
            }),
        }),

        // ── Scheduler (Cron para disparar scrapes)
        ScheduleModule.forRoot(),

        // ── Feature Modules ──────────────────────
        CrawlerModule,
        ResultsModule,
        PatternsModule,
        EventsModule,
        CacheModule,
    ],
})
export class AppModule { }
