import {
    WebSocketGateway,
    WebSocketServer,
    OnGatewayConnection,
    OnGatewayDisconnect,
} from '@nestjs/websockets';
import { Server, Socket } from 'socket.io';
import { Logger } from '@nestjs/common';
import { MatchResult } from '../results/entities/match-result.entity';
import { PatternAlert } from '../patterns/entities/pattern-alert.entity';

@WebSocketGateway({
    cors: { origin: '*' },
    namespace: '/',
})
export class EventsGateway implements OnGatewayConnection, OnGatewayDisconnect {
    @WebSocketServer()
    server: Server;

    private readonly logger = new Logger(EventsGateway.name);

    handleConnection(client: Socket) {
        this.logger.log(`Cliente conectado: ${client.id}`);
    }

    handleDisconnect(client: Socket) {
        this.logger.log(`Cliente desconectado: ${client.id}`);
    }

    /** Emite resultado novo para todos os clientes */
    emitNewResult(result: MatchResult) {
        this.server.emit('newResult', {
            id: result.id,
            league: result.league,
            homeTeam: result.homeTeam,
            awayTeam: result.awayTeam,
            homeScore: result.homeScore,
            awayScore: result.awayScore,
            scheduledAt: result.scheduledAt,
            finished: result.finished,
            market: result.market,
        });
    }

    /** Emite alerta de padrão */
    emitAlert(alert: PatternAlert) {
        this.server.emit('alert', {
            id: alert.id,
            type: alert.type,
            league: alert.league,
            message: alert.message,
            streakCount: alert.streakCount,
            createdAt: alert.createdAt,
        });
    }
}
