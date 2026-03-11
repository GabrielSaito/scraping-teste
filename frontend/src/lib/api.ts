const API = 'http://localhost:3001';

export async function fetchGrid(league?: string): Promise<any[]> {
    const url = new URL(`${API}/results/grid`);
    if (league) url.searchParams.set('league', league);
    const res = await fetch(url.toString());
    if (!res.ok) throw new Error('Falha ao carregar grid');
    return res.json();
}

export async function fetchLeagues(): Promise<string[]> {
    const res = await fetch(`${API}/results/leagues`);
    if (!res.ok) throw new Error('Falha ao carregar ligas');
    return res.json();
}
