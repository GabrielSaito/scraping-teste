import { Injectable, Logger } from '@nestjs/common';
import { InjectQueue } from '@nestjs/bullmq';
import { Queue } from 'bullmq';
import { Cron, CronExpression } from '@nestjs/schedule';
import { ConfigService } from '@nestjs/config';
import { SCRAPER_QUEUE } from './crawler.constants';
import { ScrapeJobData } from './crawler.processor';

/** Ligas de futebol virtual da Bet365 Brasil */
const LEAGUE_TARGETS: ScrapeJobData[] = [
    {
        league: 'Express Cup',
        leagueUrl: 'https://www.bet365.bet.br/#/AVR/B146/C20940364/R%5E1/',
    },
    {
        league: 'Euro Cup',
        leagueUrl: 'https://www.bet365.bet.br/#/AVR/B146/C20700663/R%5E1/',
    },
    {
        league: 'Super League',
        leagueUrl: 'https://www.bet365.bet.br/#/AVR/B146/C20120654/R%5E1/',
    },
    {
        league: 'World Cup',
        leagueUrl: 'https://www.bet365.bet.br/#/AVR/B146/C20120650/R%5E1/',
    },
    {
        league: 'Premier',
        leagueUrl: 'https://www.bet365.bet.br/#/AVR/B146/C20120653/R%5E1/',
    },
];

@Injectable()
export class CrawlerScheduler {
    private readonly logger = new Logger(CrawlerScheduler.name);

    constructor(
        @InjectQueue(SCRAPER_QUEUE)
        private readonly scraperQueue: Queue<ScrapeJobData>,
        private readonly config: ConfigService,
    ) { }

    /**
     * Dispara jobs de scraping a cada 3 minutos via Cron.
     * Cada job terá um delay aleatório para evitar detecção de padrão.
     */
    @Cron(CronExpression.EVERY_MINUTE)
    async scheduleScrapingJobs() {
        const minMs = this.config.get<number>('SCRAPER_INTERVAL_MIN_MS', 55000);
        const maxMs = this.config.get<number>('SCRAPER_INTERVAL_MAX_MS', 70000);

        for (const target of LEAGUE_TARGETS) {
            const delay = Math.floor(minMs + Math.random() * (maxMs - minMs));

            await this.scraperQueue.add('scrape', target, {
                delay,
                attempts: 3,
                backoff: { type: 'exponential', delay: 10000 },
                removeOnComplete: 100,
                removeOnFail: 50,
            });

            this.logger.debug(`Job enfileirado: ${target.league} (delay ${delay}ms)`);
        }
    }
}
