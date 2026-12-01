// Advancement to the regional championship (KP, krajský přebor) — pure functions shared by worker + web.
//
// Read from the official sheets RZL_2024_kategorie.pdf / RZL_2025_kategorie.pdf:
//  * Direct advancement (přímý postup, PP): red name. By Elo ČR standard on the list of 1.10. or 1.2. (the Elo value is
//    printed red / green), or by the Czech (MČech) / national (MČR) championship. Set per player and season.
//  * Advancement places (KP): green name, only in the category sheets. The first N players of a category, skipping players
//    with a direct advancement and girls (girls all advance to the girls' championship). N per category and season.
//  * Junioři advance nowhere (no direct advancement, no places).
import { categoryOf, seasonCategories, type Category, type SeasonSettings } from './rzl';

export type PostupKind = '1.10' | '1.2' | 'mcech' | 'mcr';
export const POSTUP_KINDS: { id: PostupKind; label: string; short: string }[] = [
  { id: '1.10', label: 'ELO k 1.10.', short: 'ELO 1.10.' },
  { id: '1.2', label: 'ELO k 1.2.', short: 'ELO 1.2.' },
  { id: 'mcech', label: 'MČech', short: 'MČech' },
  { id: 'mcr', label: 'MČR', short: 'MČR' },
];
export const postupLabel = (k: string | null | undefined) => POSTUP_KINDS.find((x) => x.id === k)?.label ?? k ?? '';
export const isEloPostup = (k: string | null | undefined): k is '1.10' | '1.2' => k === '1.10' || k === '1.2';

/** Date of the Elo list a term refers to: 1.10. of the start year, 1.2. of the next year (YYYY-MM-DD). */
export function eloListDate(term: '1.10' | '1.2', startYear: number): string {
  return term === '1.10' ? `${startYear}-10-01` : `${startYear + 1}-02-01`;
}

/**
 * Warning before taking the current Elo from chess.cz as the list of the term: the list is not out yet, or a newer
 * list (1.2.) is already current. null = fine.
 */
export function eloTermWarning(term: '1.10' | '1.2', startYear: number, today: string): string | null {
  if (today < eloListDate(term, startYear)) return `Listina Ela k ${term}. ještě nevyšla – chess.cz má zatím starší Elo.`;
  if (term === '1.10' && today >= eloListDate('1.2', startYear)) return 'Platí už listina k 1.2. – chess.cz má novější Elo než k 1.10.';
  return null;
}

export type KpRow = { playerId: number; gender: string | null; postup: string | null; total: number; placementSum: number; nTournaments: number };

/**
 * Advancement places of one category: `rows` ranked within the category (best first). Players with a direct advancement
 * and girls are skipped; a tie (points and placement sum) on the last place gives the place to everyone tied (tie = true).
 */
export function kpPlaces(rows: KpRow[], places: number): { players: Set<number>; tie: number[] } {
  const players = new Set<number>();
  if (places <= 0) return { players, tie: [] };
  const cand = rows.filter((r) => !r.postup && r.gender !== 'F' && r.nTournaments > 0);
  const chosen = cand.slice(0, places);
  const last = chosen[chosen.length - 1];
  const same = (r: KpRow) => last && r.total === last.total && r.placementSum === last.placementSum;
  const extra = cand.slice(places).filter(same);
  for (const r of [...chosen, ...extra]) players.add(r.playerId);
  return { players, tie: extra.length ? cand.filter(same).map((r) => r.playerId) : [] };
}

export type EloCandidate = { lokId: number; birthYear: number | null; gender: string | null; elo: number };

/**
 * Categories that advance to KP: all but Junioři (they advance nowhere). Older club members (adults in the chess.cz club
 * lists) fall into Junioři too, so they never get an advancement.
 */
export const advancingCategories = (hd8: boolean) => seasonCategories(hd8).filter((c) => c.id !== 'J');
export const advances = (c: Category | null | undefined): c is Category => !!c && c !== 'J';

/** Category and limit for a direct advancement by Elo; null = not eligible (girl, junior / adult, no limit, below it, no birth year). */
export function eloPostup(c: EloCandidate, s: SeasonSettings, startYear: number): { category: Category; limit: number } | null {
  if (c.gender === 'F') return null;
  const category = categoryOf(c.birthYear, startYear, s.hd8);
  if (!advances(category)) return null;
  const limit = s.ppElo[category];
  if (!category || !limit || c.elo < limit) return null;
  return { category, limit };
}
