import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { PatternAlert } from './entities/pattern-alert.entity';
import { PatternsService } from './patterns.service';
import { EventsModule } from '../events/events.module';
import { ResultsModule } from '../results/results.module';

@Module({
    imports: [
        TypeOrmModule.forFeature([PatternAlert]),
        EventsModule,
        ResultsModule,
    ],
    providers: [PatternsService],
    exports: [PatternsService],
})
export class PatternsModule { }
