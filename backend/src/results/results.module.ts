import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { MatchResult } from './entities/match-result.entity';
import { ResultsService } from './results.service';
import { ResultsController } from './results.controller';

@Module({
    imports: [TypeOrmModule.forFeature([MatchResult])],
    providers: [ResultsService],
    controllers: [ResultsController],
    exports: [ResultsService],
})
export class ResultsModule { }
