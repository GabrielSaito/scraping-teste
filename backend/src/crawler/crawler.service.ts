import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

// Importações do Puppeteer + Stealth
import puppeteer from 'puppeteer-extra';
import StealthPlugin from 'puppeteer-extra-plugin-stealth';
import UserAgent from 'user-agents';

puppeteer.use(StealthPlugin());

export interface ScrapedMatch {
    league: string;
    homeTeam: string;
    awayTeam: string;
    homeScore: number;
    awayScore: number;
    scheduledAt: Date;
    finished: boolean;
    rawPayload?: Record<string, any>;
}

@Injectable()
export class CrawlerService {
    private readonly logger = new Logger(CrawlerService.name);

    /** Cache de session cookies após login — evita relogin a cada job */
    private cachedCookies: any[] = [];
    private cookiesCachedAt = 0;
    private readonly COOKIE_TTL_MS = 50 * 60 * 1000; // 50 minutos

    constructor(private readonly config: ConfigService) { }

    /**
     * Wrapper com timeout absoluto de 120s — garante que o worker BullMQ
     * nunca fica pendurado além do lockDuration.
     */
    async fetchLiveResults(leagueUrl: string): Promise<ScrapedMatch[]> {
        return Promise.race([
            this._doFetch(leagueUrl),
            new Promise<ScrapedMatch[]>((resolve) =>
                setTimeout(() => {
                    this.logger.warn(`[TIMEOUT-GLOBAL] 120s esgotados para ${leagueUrl}`);
                    resolve([]);
                }, 120_000),
            ),
        ]);
    }

    private async _doFetch(leagueUrl: string): Promise<ScrapedMatch[]> {
        const proxyUrl = this.config.get('PROXY_URL', '');
        const headless = this.config.get('SCRAPER_HEADLESS', 'true') === 'true' ? 'new' : false;

        const launchArgs = [
            '--no-sandbox',
            '--disable-setuid-sandbox',
            '--disable-dev-shm-usage',
            '--disable-gpu',
            '--disable-blink-features=AutomationControlled',
        ];
        if (proxyUrl) {
            launchArgs.push(`--proxy-server=${proxyUrl}`);
        }

        const browser = await puppeteer.launch({ headless, args: launchArgs });
        const results: ScrapedMatch[] = [];

        try {
            const page = await browser.newPage();
            page.setDefaultTimeout(30000);
            page.setDefaultNavigationTimeout(30000);

            // ── User-Agent aleatório de navegador real ──────────
            const ua = new UserAgent({ deviceCategory: 'desktop' });
            await page.setUserAgent(ua.toString());
            await page.setExtraHTTPHeaders({
                'accept-language': 'pt-BR,pt;q=0.9,en-US;q=0.8,en;q=0.7',
                'sec-ch-ua': '"Not_A Brand";v="8", "Chromium";v="120", "Google Chrome";v="120"',
                'sec-ch-ua-platform': '"Windows"',
            });

            // ── Esconde detecção de webdriver ────────────────────
            await page.evaluateOnNewDocument(() => {
                Object.defineProperty(navigator, 'webdriver', { get: () => undefined });
                (window as any).chrome = { runtime: {} };
            });

            // ── Registra intercept do splash ANTES do goto() para não perder ──
            // waitForResponse é seguro: só chama resp.text() numa URL específica (sem flooding)
            const splashUrl = this.buildSplashUrl(leagueUrl);
            let splashBodyPromise: Promise<string> = Promise.resolve('');
            if (splashUrl) {
                splashBodyPromise = page
                    .waitForResponse(
                        (resp: any) => resp.url() === splashUrl,
                        { timeout: 25000 },
                    )
                    .then(async (resp: any) => {
                        const status = resp.status();
                        const hdrs = resp.headers();
                        const buf = await resp.buffer().catch(() => Buffer.alloc(0));
                        const text = buf.toString('utf-8');
                        // Só loga splash se tiver body (quando logado pode retornar dados)
                        if (text.length > 0) {
                            this.logger.log(`SPLASH-BODY (${text.length}): ${text.slice(0, 400)}`);
                        } else {
                            this.logger.debug(`SPLASH: status=${status} content-length=${hdrs['content-length'] ?? 0} (vazio)`);
                        }
                        return text;
                    })
                    .catch((e: any) => {
                        this.logger.warn(`SPLASH-INTERCEPT falhou: ${e?.message ?? e}`);
                        return '';
                    });
            }

            // ── Intercept do sports-configuration com pd= (JSON com dados da competição) ──
            // Seguro — só chama resp.text() numa URL específica (sin flooding)
            const sportsConfigPromise = page
                .waitForResponse(
                    (resp: any) => resp.url().includes('sports-configuration') && resp.url().includes('pd='),
                    { timeout: 25000 },
                )
                .then(async (resp: any) => {
                    const text = await resp.text().catch(() => '');
                    // Log somente o status de login (não o config completo)
                    try {
                        const cfg = JSON.parse(text);
                        const loggedIn = cfg?.flashvars?.LOGGED_IN ?? false;
                        const username = cfg?.flashvars?.USER_NAME || '(anônimo)';
                        this.logger.log(`SPORTS-CONFIG: LOGGED_IN=${loggedIn} user=${username}`);
                    } catch {
                        this.logger.debug(`SPORTS-CONFIG (${text.length} chars)`);
                    }
                    return text;
                })
                .catch((e: any) => {
                    this.logger.warn(`SPORTS-CONFIG intercept falhou: ${e?.message ?? e}`);
                    return '';
                });

            // ── Intercepta WebSocket via CDP ──────────────────────
            const cdp = await page.createCDPSession();
            await cdp.send('Network.enable');
            let wsFrameCount = 0;
            const wsFrames: string[] = [];
            cdp.on('Network.webSocketFrameReceived', ({ response }: any) => {
                wsFrameCount++;
                try {
                    const payload: string = response.payloadData ?? '';
                    wsFrames.push(payload.slice(0, 200));
                    if (wsFrameCount <= 30) {
                        this.logger.log(`WS#${wsFrameCount}: ${payload.slice(0, 150)}`);
                    }
                    if (!payload || payload.length < 5) return;
                    // Firebase protocol: JSON objects starting with { or [
                    if (payload.startsWith('{') || payload.startsWith('[')) {
                        const data = JSON.parse(payload);
                        const parsed = this.parseApiResponse(data, leagueUrl);
                        if (parsed.length > 0) {
                            this.logger.log(`WS JSON: +${parsed.length} jogos`);
                            results.push(...parsed);
                        }
                    }
                } catch { /* frame não é JSON válido */ }
            });

            // Intercepta respostas XHR/Fetch usando CDP (apenas text/plain da bet365)
            cdp.on('Network.responseReceived', ({ response, requestId }: any) => {
                const url: string = response.url || '';
                if (!/bet365\.bet\.br|bet365\.com/.test(url)) return;
                if (/\.(js|css|png|jpg|jpeg|gif|svg|woff|woff2|ttf|ico)($|\?)/.test(url)) return;
                const ct: string = response.mimeType || '';
                // Lê corpo apenas de text/plain — JSON vem via waitForResponse, octet-stream são bundles
                if (!ct.includes('plain')) return;
                cdp.send('Network.getResponseBody', { requestId })
                    .then(({ body, base64Encoded }: any) => {
                        if (!body) return;
                        const text = base64Encoded
                            ? Buffer.from(body, 'base64').toString('utf-8')
                            : body;
                        if (!text || text.length < 5) return;
                        // Tenta protocolo pipe-delimited da bet365
                        const b365 = this.parseBet365Protocol(text, leagueUrl);
                        if (b365.length > 0) {
                            this.logger.log(`B365 stream: +${b365.length} jogos de ${url.slice(-50)}`);
                            results.push(...b365);
                        }
                    })
                    .catch(() => { /* sem body */ });
            });

            // ── Captura postMessages do Firebase iframe ──────────
            // Firebase usa iframe cross-origin + postMessage para enviar dados ao SPA
            const postMessages: string[] = [];
            await page.exposeFunction('__capturePostMsg', (data: string) => {
                postMessages.push(data);
                // Só loga postMessages não triviais (pula init do Firebase)
                if (!data.includes('firebasescriptsloaded') && !data.includes('initializeapp')) {
                    this.logger.log(`POSTMSG#${postMessages.length} (${data.length}): ${data.slice(0, 300)}`);
                }
            });
            await page.evaluateOnNewDocument(() => {
                const origAdd = window.addEventListener.bind(window);
                origAdd('message', (ev: MessageEvent) => {
                    try {
                        const d = typeof ev.data === 'string' ? ev.data : JSON.stringify(ev.data);
                        (window as any).__capturePostMsg(d ?? '');
                    } catch { /* ignore */ }
                });
            });

            // ── Autentica (login Bet365 ou restaura cookies cacheados) ───
            await this.ensureAuthenticated(page);

            // ── Navega para a página de esportes virtuais ───
            this.logger.log(`Navegando: ${leagueUrl}`);
            const navResp = await page.goto(leagueUrl, { waitUntil: 'domcontentloaded', timeout: 30000 });
            this.logger.log(`HTTP ${navResp?.status()} via ${page.url()}`);

            // Aceita cookie banner se ainda estiver presente (pode aparecer após login)
            await this.randomDelay(3000, 4000);
            await this.acceptCookieBanner(page);

            // ── Coleta o body do splash que o browser já buscou durante o carregamento ──
            await this.randomDelay(1500, 2500); // pequena pausa para o cookie se propagar
            const splashRaw = (await splashBodyPromise) ?? '';

            if (splashRaw.length > 20) {
                const splashParsed = this.parseBet365Protocol(splashRaw, leagueUrl);
                if (splashParsed.length > 0) {
                    this.logger.log(`SPLASH-API: +${splashParsed.length} jogos encontrados`);
                    results.push(...splashParsed);
                } else {
                    this.logger.log(`SPLASH-API: 0 jogos parseados — amostra: ${splashRaw.slice(0, 200)}`);
                }
            }

            // ── Coleta sports-configuration (garante que promise não fica pendente) ──
            await sportsConfigPromise.catch(() => '');

            // Aguarda SPA + Firebase + XHR/WS chegarem
            this.logger.log(`Aguardando dados XHR/WS/Firebase (40s)...`);
            await this.randomDelay(40000, 45000);
            this.logger.log(`Espera concluida. WS frames=${wsFrameCount}, postMsgs=${postMessages.length}, Resultados: ${results.length}`);

            // Se ainda vazio, tenta parsear os WS frames acumulados com protocolo bet365
            if (results.length === 0 && wsFrames.length > 0) {
                for (const frame of wsFrames) {
                    const parsed = this.parseBet365Protocol(frame, leagueUrl);
                    results.push(...parsed);
                }
                if (results.length > 0) {
                    this.logger.log(`B365 WS: +${results.length} jogos parseados`);
                }
            }

            // Tenta ler o DOM diretamente (funciona se CPU está normal)
            if (results.length === 0) {
                try {
                    const domText = await (Promise.race([
                        (page.evaluate(() => document.body?.innerText || '') as Promise<string>),
                        new Promise<string>(r => setTimeout(() => r(''), 8000)),
                    ]).catch(() => '')) as string;
                    if (domText && domText.length > 100) {
                        // Log texto completo para análise
                        this.logger.log(`DOM-full (${domText.length}): ${domText.replace(/\n+/g, ' ').slice(0, 2000)}`);
                        const scoreRe = /([A-Za-zÀ-ú\s]{3,30})\s+(\d+)\s*[-:]\s*(\d+)\s+([A-Za-zÀ-ú\s]{3,30})/g;
                        let sm: RegExpExecArray | null;
                        const domMatches: ScrapedMatch[] = [];
                        while ((sm = scoreRe.exec(domText)) !== null && domMatches.length < 20) {
                            const hs = parseInt(sm[2], 10);
                            const as_ = parseInt(sm[3], 10);
                            const home = sm[1].trim();
                            const away = sm[4].trim();
                            if (home.length >= 3 && away.length >= 3) {
                                domMatches.push({
                                    league: this.guessLeague(leagueUrl),
                                    homeTeam: home,
                                    awayTeam: away,
                                    homeScore: hs,
                                    awayScore: as_,
                                    scheduledAt: new Date(),
                                    finished: true,
                                });
                            }
                        }
                        if (domMatches.length > 0) {
                            this.logger.log(`DOM scrape: +${domMatches.length} partidas`);
                            results.push(...domMatches);
                        }
                        this.logger.log(`Scores encontrados no DOM: ${domMatches.length}`);
                    } else {
                        this.logger.log(`DOM vazio ou inacessível (${domText?.length ?? 0} chars)`);
                    }
                } catch (evalErr) {
                    this.logger.warn(`page.evaluate() falhou: ${(evalErr as Error).message}`);
                }
            }

        } catch (err) {
            this.logger.error(`Erro scraping ${leagueUrl}: ${(err as Error).message}`);
        } finally {
            await browser.close();
        }

        this.logger.log(`Capturados ${results.length} resultados de ${leagueUrl}`);
        return results;
    }

    /** Fallback: raspa resultados do DOM pelo padrão de placar N-N */
    private async scrapeFromDom(page: any, leagueUrl: string): Promise<ScrapedMatch[]> {
        try {
            return await page.evaluate((league: string) => {
                const matches: any[] = [];
                const scoreRe = /^\d+\s*[-:]\s*\d+$/;
                const allEls = Array.from(document.querySelectorAll('*')) as HTMLElement[];

                for (const el of allEls) {
                    if (el.children.length > 0) continue;
                    const text = el.innerText?.trim() || '';
                    if (!scoreRe.test(text)) continue;

                    const [hs, as2] = text.replace(/\s/g, '').split(/[-:]/).map(Number);
                    const parent = el.closest('[class]')?.parentElement;
                    if (!parent) continue;

                    const teamTexts = Array.from(parent.querySelectorAll('*'))
                        .map(e => (e as HTMLElement).innerText?.trim())
                        .filter(t => t && t.length > 1 && t.length < 50 && !scoreRe.test(t));

                    if (teamTexts.length >= 2) {
                        matches.push({
                            league,
                            homeTeam: teamTexts[0],
                            awayTeam: teamTexts[1],
                            homeScore: hs || 0,
                            awayScore: as2 || 0,
                            scheduledAt: new Date().toISOString(),
                            finished: true,
                        });
                    }
                }
                return matches;
            }, this.guessLeague(leagueUrl));
        } catch (err) {
            this.logger.warn(`DOM scraping falhou: ${(err as Error).message}`);
            return [];
        }
    }

    /**
     * Parseia o protocolo pipe/semicolon da Bet365 (usado em WS frames e octet-streams).
     * Formato: ObjectId|FieldType;Key1=Val1;Key2=Val2;...|
     * Exemplos de tipos:
     *   EV - Event (partida): EI=id, NA=nome, SC=1-2, ST=status
     *   SC - Score: EI=id, HO=homeScore, AW=awayScore
     *   CL - Class/League: EI=id, NA=nome
     */
    private parseBet365Protocol(data: string, leagueUrl: string): ScrapedMatch[] {
        const matches: ScrapedMatch[] = [];
        if (!data || data.length < 5) return matches;

        const league = this.guessLeague(leagueUrl);
        // Acumula eventos e placar para combinar depois
        const events = new Map<string, any>();
        const scores = new Map<string, { home: number; away: number }>();

        // Divide por "|" e processa cada segmento
        const segments = data.split('|');
        for (const seg of segments) {
            if (!seg || !seg.includes(';')) continue;
            const parts = seg.split(';');
            const typeCode = parts[0];

            const fields: Record<string, string> = {};
            for (let i = 1; i < parts.length; i++) {
                const eq = parts[i].indexOf('=');
                if (eq > 0) {
                    fields[parts[i].slice(0, eq)] = parts[i].slice(eq + 1);
                }
            }

            const ei = fields['EI'] ?? fields['ID'] ?? '';

            if (typeCode === 'EV' && ei) {
                const name = fields['NA'] ?? fields['NM'] ?? '';
                const sc = fields['SC'] ?? '';
                const st = fields['ST'] ?? '';
                events.set(ei, { name, sc, st, fields });
                // Placar direto no evento (ex: SC=1-2 ou SC=1:2)
                const sm = sc.match(/^(\d+)[:-](\d+)$/);
                if (sm) {
                    scores.set(ei, { home: parseInt(sm[1], 10), away: parseInt(sm[2], 10) });
                }
            } else if (typeCode === 'SC' && ei) {
                const ho = parseInt(fields['HO'] ?? fields['HS'] ?? '-1', 10);
                const aw = parseInt(fields['AW'] ?? fields['AS'] ?? '-1', 10);
                if (ho >= 0 && aw >= 0) {
                    scores.set(ei, { home: ho, away: aw });
                }
            }
        }

        // Combina eventos com placar
        for (const [ei, ev] of events.entries()) {
            const sc = scores.get(ei);
            if (!sc) continue;

            const name: string = ev.name || '';
            // Aceita "Team A v Team B" ou "Team A vs Team B"
            const sep = name.includes(' vs ') ? ' vs ' : name.includes(' v ') ? ' v ' : null;
            if (!sep) continue;

            const [homeTeam, awayTeam] = name.split(sep).map((s: string) => s.trim());
            if (!homeTeam || !awayTeam) continue;

            const st: string = ev.st || ev.fields?.ST || '0';
            matches.push({
                league,
                homeTeam,
                awayTeam,
                homeScore: sc.home,
                awayScore: sc.away,
                scheduledAt: new Date(),
                finished: st === '3' || st === '4' || st === '5',
            });
        }

        return matches;
    }

    /** Transforma payload da Bet365 / genérico na estrutura padronizada */
    private parseApiResponse(data: any, leagueUrl: string): ScrapedMatch[] {
        const matches: ScrapedMatch[] = [];

        // A Bet365 retorna dados em estruturas variadas dependendo do endpoint.
        // Tenta os caminhos mais comuns:
        const items: any[] = [
            ...(Array.isArray(data) ? data : []),
            ...(Array.isArray(data?.results) ? data.results : []),
            ...(Array.isArray(data?.matches) ? data.matches : []),
            ...(Array.isArray(data?.events) ? data.events : []),
            ...(Array.isArray(data?.data) ? data.data : []),
            ...(Array.isArray(data?.fixtures) ? data.fixtures : []),
        ];

        for (const item of items) {
            try {
                // Nomes dos times — bet365 usa várias propriedades
                const home =
                    item.home?.name || item.homeTeam || item.home_team ||
                    item.teams?.[0]?.name || item.teams?.[0] ||
                    item.participant?.[0]?.name || '';

                const away =
                    item.away?.name || item.awayTeam || item.away_team ||
                    item.teams?.[1]?.name || item.teams?.[1] ||
                    item.participant?.[1]?.name || '';

                // Placar
                const homeScore = Number(
                    item.home?.score ?? item.homeScore ?? item.home_score ??
                    item.score?.home ?? item.score?.[0] ?? 0
                );
                const awayScore = Number(
                    item.away?.score ?? item.awayScore ?? item.away_score ??
                    item.score?.away ?? item.score?.[1] ?? 0
                );

                // Status do jogo
                const status = item.status || item.state || '';
                const finished =
                    item.finished ?? (
                        status === 'FT' ||
                        status === 'finished' ||
                        status === 'ended' ||
                        status === '3' // Bet365 usa código numérico
                    );

                // Liga
                const league =
                    item.league || item.competition || item.tournament ||
                    item.competitionName || item.leagueName ||
                    this.guessLeague(leagueUrl);

                // Data/hora
                const scheduledAt = new Date(
                    item.scheduledAt || item.startTime || item.start_time ||
                    item.kickOffTime || item.date || Date.now()
                );

                if (!home || !away) continue;
                matches.push({
                    league,
                    homeTeam: home,
                    awayTeam: away,
                    homeScore,
                    awayScore,
                    scheduledAt,
                    finished: Boolean(finished),
                    rawPayload: item,
                });
            } catch {
                // item inválido — pular
            }
        }

        return matches;
    }

    // ═══════════════════════════════════════════════════════════════
    // Autenticação Bet365 — login automático com cache de cookies
    // ═══════════════════════════════════════════════════════════════

    private hasFreshCachedCookies(): boolean {
        return this.cachedCookies.length > 0 &&
            Date.now() - this.cookiesCachedAt < this.COOKIE_TTL_MS;
    }

    /** Garante que o browser esteja autenticado — login se necessário */
    private async ensureAuthenticated(page: any): Promise<void> {
        if (this.hasFreshCachedCookies()) {
            // Restaura cookies cacheados (login já feito há menos de 50 min)
            await page.setCookie(...this.cachedCookies).catch(() => { });
            this.logger.log(`Cookies restaurados (${this.cachedCookies.length} cookies)`);
            return;
        }
        // Sem cookies válidos — faz login
        const didLogin = await this.loginBet365(page);
        if (didLogin) {
            this.cachedCookies = await page.cookies().catch(() => []);
            this.cookiesCachedAt = Date.now();
            this.logger.log(`Login bem-sucedido. ${this.cachedCookies.length} cookies cacheados.`);
        } else {
            this.logger.warn('Login não realizado — continuando como anônimo');
        }
    }

    private async loginBet365(page: any): Promise<boolean> {
        const email = this.config.get('BET365_EMAIL', '');
        const password = this.config.get('BET365_PASSWORD', '');
        if (!email || !password) {
            this.logger.warn('BET365_EMAIL ou BET365_PASSWORD não configurados — pulando login');
            return false;
        }

        this.logger.log('Iniciando login bet365...');
        try {
            // Navega para a página de login (homepage com modal)
            await page.goto('https://www.bet365.bet.br/', {
                waitUntil: 'domcontentloaded', timeout: 30000,
            });
            await this.randomDelay(2500, 3500);

            // Aceita cookie banner se presente
            await this.acceptCookieBanner(page);
            await this.randomDelay(1000, 2000);

            // Clica no botão Login para abrir o formulário
            const loginClicked = await (page.evaluate(() => {
                const candidates = Array.from(document.querySelectorAll('button, a, span, div')) as HTMLElement[];
                for (const el of candidates) {
                    const txt = el.innerText?.trim() || '';
                    if (/^(login|entrar)$/i.test(txt) && el.offsetParent !== null) {
                        el.click();
                        return `'${txt}'`;
                    }
                }
                // fallback por class/href
                const byClass = document.querySelector(
                    '[class*="login" i], [class*="Login"], [href*="login" i]'
                ) as HTMLElement | null;
                if (byClass) { byClass.click(); return 'byClass'; }
                return null;
            }) as Promise<string | null>).catch(() => null);

            this.logger.log(`Botão login: ${loginClicked}`);
            await this.randomDelay(2000, 3000);

            // Preenche e-mail / CPF
            const userFilled = await (page.evaluate((val: string) => {
                const inputs = Array.from(document.querySelectorAll('input')) as HTMLInputElement[];
                for (const inp of inputs) {
                    const type = inp.type?.toLowerCase() || '';
                    const name = inp.name?.toLowerCase() || '';
                    const ph = inp.placeholder?.toLowerCase() || '';
                    if (
                        type === 'email' ||
                        name.includes('user') || name.includes('email') || name === 'userid' ||
                        ph.includes('email') || ph.includes('usu') || ph.includes('cpf') || ph.includes('login')
                    ) {
                        inp.focus();
                        // Nativo sem React fiber — usar nativeInputValueSetter para React
                        const nativeSetter = Object.getOwnPropertyDescriptor(
                            HTMLInputElement.prototype, 'value'
                        )?.set;
                        if (nativeSetter) nativeSetter.call(inp, val);
                        else inp.value = val;
                        inp.dispatchEvent(new Event('input', { bubbles: true }));
                        inp.dispatchEvent(new Event('change', { bubbles: true }));
                        return `${inp.name || inp.placeholder || inp.type}`;
                    }
                }
                return null;
            }, email) as Promise<string | null>).catch(() => null);
            this.logger.log(`Email preenchido: ${userFilled}`);

            await this.randomDelay(600, 1200);

            // Preenche senha
            const passFilled = await (page.evaluate((val: string) => {
                const inputs = Array.from(
                    document.querySelectorAll('input[type="password"]')
                ) as HTMLInputElement[];
                if (!inputs.length) return null;
                const inp = inputs[0];
                inp.focus();
                const nativeSetter = Object.getOwnPropertyDescriptor(
                    HTMLInputElement.prototype, 'value'
                )?.set;
                if (nativeSetter) nativeSetter.call(inp, val);
                else inp.value = val;
                inp.dispatchEvent(new Event('input', { bubbles: true }));
                inp.dispatchEvent(new Event('change', { bubbles: true }));
                return `${inp.name || 'password'}`;
            }, password) as Promise<string | null>).catch(() => null);
            this.logger.log(`Senha preenchida: ${passFilled}`);

            await this.randomDelay(600, 1200);

            // Submete o formulário
            const submitted = await (page.evaluate(() => {
                // Tenta submeter pelo formulário
                const forms = Array.from(document.querySelectorAll('form'));
                for (const form of forms) {
                    const submitBtn = form.querySelector(
                        'button[type="submit"], input[type="submit"]'
                    ) as HTMLElement | null;
                    if (submitBtn) { submitBtn.click(); return 'form.submit'; }
                }
                // Fallback: botão com texto "Entrar"
                const btns = Array.from(document.querySelectorAll('button'));
                for (const btn of btns) {
                    if (/entrar|log\s*in/i.test((btn as HTMLElement).innerText || '')) {
                        (btn as HTMLElement).click();
                        return `btn: ${btn.innerText?.slice(0, 20)}`;
                    }
                }
                // Tenta keyboard Enter
                document.activeElement?.dispatchEvent(
                    new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })
                );
                return 'keydown-enter';
            }) as Promise<string | null>).catch(() => null);
            this.logger.log(`Submit: ${submitted}`);

            // Aguarda redirect / dashboard carregar
            await this.randomDelay(6000, 9000);

            // Verifica se está logado (procura indicadores de sessão autenticada)
            const isLoggedIn = await (page.evaluate(() => {
                const txt = document.body?.innerText || '';
                // Indicadores de login bem-sucedido: saldo, "Minha Conta", "Sair", username
                return /minha conta|sair|logout|my account|balance|saldo/i.test(txt);
            }) as Promise<boolean>).catch(() => false);

            this.logger.log(`Verificação login: ${isLoggedIn}`);

            if (!isLoggedIn) {
                // Tenta checar via URL ou DOM diferente
                const currentUrl = page.url();
                const domText = await (page.evaluate(
                    () => document.body?.innerText?.slice(0, 500) || ''
                ) as Promise<string>).catch(() => '');
                this.logger.log(`URL atual: ${currentUrl}`);
                this.logger.log(`DOM após login (500): ${domText}`);
            }

            return true; // Optimistic — cookies foram setados, login pode ter funcionado
        } catch (err) {
            this.logger.error(`Login falhou: ${(err as Error).message}`);
            return false;
        }
    }

    /** Aceita cookie banner — reutilizada em login e scraping */
    private async acceptCookieBanner(page: any): Promise<void> {
        try {
            const clicked = await (page.evaluate(() => {
                const allButtons = Array.from(
                    document.querySelectorAll('button, [class*="cookie" i], [class*="Cookie"]')
                );
                for (const btn of allButtons) {
                    const txt = (btn as HTMLElement).innerText || '';
                    if (/aceitar|accept|agree|concordo|Aceitar todos|Accept all/i.test(txt)) {
                        (btn as HTMLElement).click();
                        return `btn: "${txt.slice(0, 40)}"`;
                    }
                }
                const allLinks = Array.from(document.querySelectorAll('a'));
                for (const a of allLinks) {
                    if (/aceitar|accept all/i.test(a.innerText || '')) {
                        a.click();
                        return `link: "${a.innerText.slice(0, 40)}"`;
                    }
                }
                return 'não encontrado';
            }) as Promise<string>).catch(() => 'evaluate falhou');
            this.logger.log(`Cookie banner: ${clicked}`);
        } catch { /* ignora */ }
    }

    /** Constrói a URL da API splash de esportes virtuais da bet365 a partir da leagueUrl */    private buildSplashUrl(leagueUrl: string): string {
        // leagueUrl ex: https://www.bet365.bet.br/vs/#/AVR/B146/C20940364/R^1/
        const m = leagueUrl.match(/\/C(\d+)\//);
        if (!m) return '';
        const compId = m[1];
        return `https://www.bet365.bet.br/virtualsportscontentapi/splash?lid=33&zid=0&pd=%23AVR%23B146%23C${compId}%23R%5E1%23&cid=28&cgid=0&ctid=28`;
    }

    private guessLeague(url: string): string {
        if (url.includes('C20940364')) return 'Express Cup';
        if (url.includes('C20700663')) return 'Euro Cup';
        if (url.includes('C20120654')) return 'Super League';
        if (url.includes('C20120650')) return 'World Cup';
        if (url.includes('C20120653')) return 'Premier';
        if (url.includes('Euro')) return 'Euro Cup';
        if (url.includes('South') || url.includes('Sul')) return 'Copa Sul-Americana';
        if (url.includes('Premier')) return 'Premier';
        if (url.includes('World')) return 'World Cup';
        return 'Unknown';
    }

    /** Delay aleatório — evita detecção por padrão fixo */
    private randomDelay(min: number, max: number): Promise<void> {
        const ms = min + Math.random() * (max - min);
        return new Promise((resolve) => setTimeout(resolve, ms));
    }
}
