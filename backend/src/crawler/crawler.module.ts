import { Module } from '@nestjs/common';
import { BullModule } from '@nestjs/bullmq';
import { CrawlerService } from './crawler.service';
import { CrawlerProcessor } from './crawler.processor';
import { CrawlerScheduler } from './crawler.scheduler';
import { ResultsModule } from '../results/results.module';
import { PatternsModule } from '../patterns/patterns.module';
import { EventsModule } from '../events/events.module';
import { CacheModule } from '../cache/cache.module';
import { SCRAPER_QUEUE } from './crawler.constants';

export { SCRAPER_QUEUE };

@Module({
    imports: [
        BullModule.registerQueue({ name: SCRAPER_QUEUE }),
        ResultsModule,
        PatternsModule,
        EventsModule,
        CacheModule,
    ],
    providers: [CrawlerService, CrawlerProcessor, CrawlerScheduler],
    exports: [CrawlerService],
})
export class CrawlerModule { }
