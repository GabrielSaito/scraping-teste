import { Processor, WorkerHost } from '@nestjs/bullmq';
import { Logger } from '@nestjs/common';
import { Job } from 'bullmq';
import { CrawlerService, ScrapedMatch } from './crawler.service';
import { ResultsService } from '../results/results.service';
import { PatternsService } from '../patterns/patterns.service';
import { EventsGateway } from '../events/events.gateway';
import { RedisCacheService } from '../cache/redis-cache.service';
import { SCRAPER_QUEUE } from './crawler.constants';

export interface ScrapeJobData {
    leagueUrl: string;
    league: string;
}

@Processor(SCRAPER_QUEUE, {
    concurrency: 1, // 1 Puppeteer por vez — evita OOM em Docker Alpine
    lockDuration: 120_000, // 120s de lock — job não é marcado stalled cedo demais
    lockRenewTime: 40_000, // renova o lock a cada 40s
})
export class CrawlerProcessor extends WorkerHost {
    private readonly logger = new Logger(CrawlerProcessor.name);

    constructor(
        private readonly crawler: CrawlerService,
        private readonly results: ResultsService,
        private readonly patterns: PatternsService,
        private readonly events: EventsGateway,
        private readonly cache: RedisCacheService,
    ) {
        super();
    }

    async process(job: Job<ScrapeJobData>): Promise<number> {
        const { leagueUrl, league } = job.data;
        this.logger.log(`[Job ${job.id}] Scraping ${league} — ${leagueUrl}`);

        const scraped: ScrapedMatch[] = await this.crawler.fetchLiveResults(leagueUrl);

        let saved = 0;
        for (const match of scraped) {
            const entity = await this.results.upsert(match);
            saved++;

            // Emite resultado em tempo real para todos os clientes conectados
            this.events.emitNewResult(entity);

            // Atualiza cache do Grid no Redis
            await this.cache.updateGridCache(entity);

            // Roda Pattern Engine se jogo finalizado
            if (entity.finished) {
                await this.patterns.analyzeAfterMatch(entity);
            }
        }

        this.logger.log(`[Job ${job.id}] Salvos ${saved} resultados de ${league}`);
        return saved;
    }
}
