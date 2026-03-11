import { Controller, Get, Query } from '@nestjs/common';
import { ApiOperation, ApiQuery, ApiTags } from '@nestjs/swagger';
import { ResultsService } from './results.service';

@ApiTags('results')
@Controller('results')
export class ResultsController {
    constructor(private readonly resultsService: ResultsService) { }

    /** GET /results/grid?league=Euro */
    @ApiOperation({ summary: 'Grade de resultados do dia' })
    @ApiQuery({ name: 'league', required: false, description: 'Filtrar por liga' })
    @Get('grid')
    getGrid(@Query('league') league?: string) {
        return this.resultsService.getTodayGrid(league);
    }

    /** GET /results/leagues */
    @ApiOperation({ summary: 'Lista de ligas disponíveis' })
    @Get('leagues')
    getLeagues() {
        return this.resultsService.getLeagues();
    }
}
