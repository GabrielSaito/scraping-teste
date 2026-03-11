# ⚽ VirtualBet — Plataforma de Análise de Apostas Virtuais

Sistema completo de captura, análise e visualização em tempo real de resultados de apostas virtuais.

---

## 📐 Arquitetura

```
┌──────────────┐     BullMQ      ┌──────────────────┐     Socket.io     ┌───────────────┐
│   Scheduler  │ ───────────────▶│  Crawler Worker  │ ─────────────────▶│   SvelteKit   │
│  (Cron Jobs) │    Job Queue    │  (Puppeteer +    │   Real-time       │   Dashboard   │
│              │                 │   Stealth)       │   Events          │   (Grid 24h)  │
└──────────────┘                 └────────┬─────────┘                   └───────────────┘
                                          │
                                 ┌────────▼─────────┐
                                 │   PostgreSQL      │  ◄── Histórico
                                 │   + Redis Cache   │  ◄── Grid do Dia
                                 └──────────────────┘
                                          │
                                 ┌────────▼─────────┐
                                 │  Pattern Engine   │ ──▶ Alertas (Gale, Streak, etc.)
                                 └──────────────────┘
```

## 🛠 Stack Técnica

| Camada       | Tecnologia                                          |
| ------------ | --------------------------------------------------- |
| **Backend**  | NestJS, TypeORM, PostgreSQL, Redis, BullMQ          |
| **Scraping** | Puppeteer-extra + Stealth Plugin + Ghost Cursor      |
| **Real-time**| Socket.io (WebSocket gateway)                        |
| **Frontend** | SvelteKit + Tailwind CSS + Lucide Icons              |
| **Infra**    | Docker Compose (Postgres, Redis, Backend, Frontend)  |

---

## 🚀 Quick Start

### 1. Com Docker (recomendado)

```bash
# Sobe tudo: Postgres, Redis, Backend, Frontend
docker compose up -d

# Backend → http://localhost:3000
# Frontend → http://localhost:5173
```

### 2. Desenvolvimento local

```bash
# Terminal 1 — Backend
cd backend
cp .env.example .env    # ajuste as variáveis
npm install
npm run start:dev

# Terminal 2 — Frontend
cd frontend
npm install
npm run dev
```

> **Pré-requisitos locais:** Node 20+, PostgreSQL 16+, Redis 7+

---

## 📁 Estrutura de Pastas

```
plataforma-teste/
├── backend/
│   ├── src/
│   │   ├── cache/             # Redis cache layer
│   │   ├── crawler/           # Puppeteer scraper + BullMQ worker
│   │   ├── events/            # Socket.io gateway
│   │   ├── patterns/          # Pattern Engine (alertas)
│   │   ├── results/           # Entidade MatchResult + CRUD
│   │   ├── app.module.ts
│   │   └── main.ts
│   ├── Dockerfile
│   └── .env.example
├── frontend/
│   ├── src/
│   │   ├── lib/
│   │   │   ├── components/    # Grid, AlertPanel, Filters
│   │   │   ├── api.ts         # REST client
│   │   │   ├── socket.ts      # Socket.io stores
│   │   │   ├── grid-utils.ts  # Lógica do Grid 24h
│   │   │   └── types.ts       # Tipos TypeScript
│   │   └── routes/
│   │       ├── +layout.svelte
│   │       └── +page.svelte
│   └── Dockerfile
├── docker-compose.yml
└── README.md
```

---

## ⚙️ Configuração

Variáveis de ambiente do backend (`.env`):

| Variável                | Descrição                              | Default              |
| ----------------------- | -------------------------------------- | -------------------- |
| `DB_HOST`               | Host do PostgreSQL                     | `localhost`          |
| `DB_PORT`               | Porta do PostgreSQL                    | `5432`               |
| `DB_USER`               | Usuário do banco                       | `postgres`           |
| `DB_PASS`               | Senha do banco                         | `postgres`           |
| `DB_NAME`               | Nome do banco                          | `apostas_db`         |
| `REDIS_HOST`            | Host do Redis                          | `localhost`          |
| `REDIS_PORT`            | Porta do Redis                         | `6379`               |
| `PROXY_URL`             | Proxy residencial rotativo             | (vazio)              |
| `SCRAPER_HEADLESS`      | Executar Puppeteer headless            | `true`               |
| `SCRAPER_INTERVAL_MIN_MS`| Delay mínimo entre scrapes (ms)       | `55000`              |
| `SCRAPER_INTERVAL_MAX_MS`| Delay máximo entre scrapes (ms)       | `70000`              |
| `CORS_ORIGIN`           | Origem permitida pelo CORS             | `http://localhost:5173` |

---

## 🔒 Anti-Detecção (Checklist)

- [x] **Puppeteer Stealth Plugin** — remove fingerprints do headless
- [x] **Rotação de User-Agent** — cada sessão usa UA real diferente
- [x] **Ghost Cursor** — movimentos de mouse orgânicos
- [x] **Headers de Chrome real** — `sec-ch-ua`, `accept-language`, etc.
- [x] **Intervalos aleatórios** — delay entre `SCRAPER_INTERVAL_MIN` e `MAX` (sem `setInterval` fixo)
- [x] **Suporte a Proxy Residencial** — via `--proxy-server` arg
- [x] **Interceptação XHR** — captura JSON da API sem renderizar HTML pesado
- [x] **Redis Cache** — Grid do dia servido do Redis, Postgres só para histórico

---

## 🧠 Pattern Engine

O sistema detecta automaticamente:

| Padrão            | Trigger                                      | Alerta                                       |
| ----------------- | -------------------------------------------- | -------------------------------------------- |
| **Streak Under**  | 4+ jogos consecutivos com < 3 gols           | "Possível entrada em Over"                   |
| **Streak Over**   | 4+ jogos consecutivos com ≥ 3 gols           | "Possível entrada em Under"                  |
| **Streak BTTS**   | 4+ jogos com ambos marcando                  | "Sequência de Ambas Marcam"                  |
| **Gale**          | Mesmo placar exato repetido 4+ vezes         | "Placar X-Y se repetiu Nx"                   |

Todos os alertas são emitidos via **Socket.io** em tempo real.

---

## 📊 Frontend — Grid 24h

- **24 linhas** (horas: 00h–23h) × **20 colunas** (minutos: :01, :04, :07 … :58)
- Células mudam de cor ao vivo: 🟢 Verde (≥ 2 gols) / 🔴 Vermelho (< 2 gols)
- Filtros por **Liga** e **Mercado** (Over 2.5, Under 2.5, Ambas Marcam, Placar Exato)
- Tooltip com detalhes do jogo ao passar o mouse

---

## 📝 Próximos Passos

1. Substituir URLs de exemplo em `crawler.scheduler.ts` pelas URLs reais das APIs
2. Configurar proxy residencial real no `.env`
3. Ajustar `parseApiResponse()` para o formato JSON específico de cada plataforma
4. Adicionar autenticação (JWT/OAuth) ao dashboard
5. Implementar histórico com gráficos (Chart.js / D3)
6. Deploy com CI/CD (GitHub Actions → VPS / Railway / Fly.io)
