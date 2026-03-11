import { io, Socket } from 'socket.io-client';
import { writable } from 'svelte/store';
import type { MatchResult, PatternAlert } from './types';

const BACKEND_URL = 'http://localhost:3001';

// ── Stores reativos ──────────────────────────────
export const results = writable<MatchResult[]>([]);
export const alerts = writable<PatternAlert[]>([]);
export const connected = writable(false);

// ── Socket singleton ─────────────────────────────
let socket: Socket | null = null;

export function initSocket(): Socket {
    if (socket) return socket;

    socket = io(BACKEND_URL, {
        transports: ['websocket', 'polling'],
        reconnectionAttempts: Infinity,
        reconnectionDelay: 2000,
    });

    socket.on('connect', () => {
        connected.set(true);
        console.log('🟢 Socket conectado');
    });

    socket.on('disconnect', () => {
        connected.set(false);
        console.log('🔴 Socket desconectado');
    });

    socket.on('newResult', (data: MatchResult) => {
        results.update((prev) => {
            const idx = prev.findIndex((r) => r.id === data.id);
            if (idx >= 0) {
                prev[idx] = data;
                return [...prev];
            }
            return [...prev, data];
        });
    });

    socket.on('alert', (data: PatternAlert) => {
        alerts.update((prev) => [data, ...prev].slice(0, 50));
    });

    return socket;
}

export function destroySocket() {
    socket?.disconnect();
    socket = null;
}
