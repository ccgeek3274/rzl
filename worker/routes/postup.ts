// Advancement (postupy): direct advancements of a season, players added from chess.cz, the bulk "by Elo" determination.
import { Hono } from 'hono';
import { eloPostup, eloTermWarning, isEloPostup, POSTUP_KINDS, postupLabel } from '../../shared/postup';
import { CATEGORIES, categoryOf, mergeSettings } from '../../shared/rzl';
import { guessGender, nameKey, splitCrName } from '../../shared/text';
import type { EloPostupItem, EloScanStep } from '../../shared/types';
import { cachedClub, getClubMembers, getMember, type ChessczMember } from '../lib/chesscz';
import { fail, now } from '../lib/http';
import { unavailableMessage } from '../lib/gate';
import { clubFor } from '../lib/importer';
import { logDecision, playerLabel } from '../lib/log';
import { chessczOf, eligibility, getSeason, loadSeason, playerName, type LoadedSeason, type PlayerRow } from '../lib/season';
import { enrichFromChesscz } from './players';
import type { AppEnv } from '../types';

export const postup = new Hono<AppEnv>();

const today = () => new Date().toISOString().slice(0, 10);

/**
 * chess.cz clubs of the region: a club code counts when most of the players we know from it (their chess.cz record)
 * play for the region. Code → our club (the one most of them play for).
 */
export function regionalClubs(L: LoadedSeason): Map<string, number | null> {
  const stat = new Map<string, { in: number; out: number; clubs: Map<number, number> }>();
  for (const p of L.allPlayers) {
    const code = chessczOf(p)?.clubId;
    if (!code) continue;
    const s = stat.get(code) ?? stat.set(code, { in: 0, out: 0, clubs: new Map() }).get(code)!;
    const el = eligibility(p);
    if (el === 'in') s.in++;
    else if (el === 'out') s.out++;
    if (p.club_id) s.clubs.set(p.club_id, (s.clubs.get(p.club_id) ?? 0) + 1);
  }
  const out = new Map<string, number | null>();
  for (const [code, s] of [...stat].sort((a, b) => a[0].localeCompare(b[0]))) {
    if (s.in <= s.out) continue;
    out.set(code, [...s.clubs].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null);
  }
  return out;
}

/** Our club for a chess.cz club: the one its known members play for, else a club by the chess.cz name (region undecided). */
async function clubForCode(db: D1Database, code: string | null, name: string | null): Promise<number | null> {
  if (code) {
    const r = await db
      .prepare(`SELECT club_id, COUNT(*) AS n FROM players WHERE json_extract(chesscz, '$.clubId') = ? AND club_id IS NOT NULL GROUP BY club_id ORDER BY n DESC LIMIT 1`)
      .bind(code)
      .first<{ club_id: number }>();
    if (r) return r.club_id;
  }
  return name ? clubFor(db, name) : null;
}

async function playerByLok(db: D1Database, lokId: number): Promise<PlayerRow | null> {
  return db
    .prepare('SELECT p.*, c.name AS club_name, c.region AS club_region FROM players p LEFT JOIN clubs c ON c.id = p.club_id WHERE p.lok_id = ?')
    .bind(lokId)
    .first<PlayerRow>();
}

/** New player from a chess.cz record (name, gender, birth year, club, Elo). */
async function createFromChesscz(db: D1Database, m: ChessczMember): Promise<number> {
  const { surname, firstName } = splitCrName(m.fullName);
  const clubId = await clubForCode(db, m.clubId, m.clubName);
  const res = await db
    .prepare(
      `INSERT INTO players (lok_id, surname, first_name, name_key, gender, gender_source, birth_year, birth_source, club_id, created_at)
       VALUES (?, ?, ?, ?, ?, 'chesscz', ?, 'chesscz', ?, ?)`
    )
    .bind(m.czeId, surname, firstName, nameKey(surname, firstName), m.gender, m.birthYear, clubId, now())
    .run();
  const id = Number(res.meta.last_row_id);
  const row = await db.prepare('SELECT p.*, NULL AS club_name, NULL AS club_region FROM players p WHERE id = ?').bind(id).first<PlayerRow>();
  await enrichFromChesscz(db, row!); // chess.cz snapshot (Elo, registration) from the cache
  return id;
}

async function addToSeason(db: D1Database, seasonId: number, playerId: number, set: { postup?: string; postupElo?: number | null; added?: boolean }) {
  await db
    .prepare(
      `INSERT INTO season_players (season_id, player_id, postup, postup_elo, added_at) VALUES (?1, ?2, ?3, ?4, ?5)
       ON CONFLICT(season_id, player_id) DO UPDATE SET
         postup = COALESCE(season_players.postup, excluded.postup),
         postup_elo = CASE WHEN season_players.postup IS NULL THEN excluded.postup_elo ELSE season_players.postup_elo END,
         added_at = COALESCE(season_players.added_at, excluded.added_at)`
    )
    .bind(seasonId, playerId, set.postup ?? null, set.postupElo ?? null, set.added ? now() : null)
    .run();
}

/** Direct advancement of one player set / changed / removed by hand (player card). */
postup.put('/:id/players/:pid/postup', async (c) => {
  const seasonId = Number(c.req.param('id'));
  const pid = Number(c.req.param('pid'));
  const body = await c.req.json<{ postup: string | null }>();
  const kind = body.postup || null;
  if (kind && !POSTUP_KINDS.some((k) => k.id === kind)) fail(422, 'Neznámý druh postupu');
  const p = await c.env.DB.prepare('SELECT chesscz, birth_year FROM players WHERE id = ?').bind(pid).first<{ chesscz: string | null; birth_year: number | null }>();
  if (!p) fail(404, 'Hráč nenalezen');
  const season = await getSeason(c.env.DB, seasonId);
  if (kind && categoryOf(p.birth_year, season.start_year, mergeSettings(JSON.parse(season.settings || '{}')).hd8) === 'J') fail(422, 'Junioři nepostupují');
  const prev = await c.env.DB.prepare('SELECT postup FROM season_players WHERE season_id = ? AND player_id = ?').bind(seasonId, pid).first<{ postup: string | null }>();
  if ((prev?.postup ?? null) === kind) return c.json({ ok: true });
  // An Elo advancement set by hand keeps the player's current Elo ČR standard as its value.
  const elo = isEloPostup(kind) ? (JSON.parse(p.chesscz ?? 'null')?.czeStdElo as number | undefined) || null : null;
  await c.env.DB.prepare(
    `INSERT INTO season_players (season_id, player_id, postup, postup_elo) VALUES (?1, ?2, ?3, ?4)
     ON CONFLICT(season_id, player_id) DO UPDATE SET postup = excluded.postup, postup_elo = excluded.postup_elo`
  )
    .bind(seasonId, pid, kind, elo)
    .run();
  await logDecision(c.env.DB, {
    seasonId,
    kind: 'player',
    title: kind
      ? `Přímý postup: ${await playerLabel(c.env.DB, pid)} – ${postupLabel(kind)}${elo ? ` (Elo ${elo})` : ''}`
      : `Přímý postup zrušen: ${await playerLabel(c.env.DB, pid)} (byl ${postupLabel(prev?.postup)})`,
    playerId: pid,
  });
  return c.json({ ok: true });
});

/** Player from chess.cz by LOK: preview (confirm = false) or add to the season. */
postup.post('/:id/players/add', async (c) => {
  const seasonId = Number(c.req.param('id'));
  const season = await getSeason(c.env.DB, seasonId);
  const { lokId, confirm } = await c.req.json<{ lokId: number; confirm?: boolean }>();
  if (!Number.isInteger(lokId) || lokId <= 0) fail(422, 'Zadejte LOK (číslo registrace)');
  const m = await getMember(c.env.DB, lokId);
  if (m.status === 'unavailable') fail(503, await unavailableMessage(c.env.DB, 'chesscz', 'chess.cz'));
  if (m.status === 'notfound') fail(404, `LOK ${lokId} na chess.cz neexistuje`);
  const existing = await playerByLok(c.env.DB, lokId);
  const inSeason = existing
    ? !!(await c.env.DB.prepare(
        `SELECT 1 FROM entries e JOIN tournaments t ON t.id = e.tournament_id WHERE t.season_id = ?1 AND e.player_id = ?2
         UNION SELECT 1 FROM season_players WHERE season_id = ?1 AND player_id = ?2 AND (added_at IS NOT NULL OR postup IS NOT NULL)`
      )
        .bind(seasonId, existing.id)
        .first())
    : false;
  const d = m.data;
  const preview = {
    lokId,
    name: d.fullName,
    gender: d.gender,
    birthYear: d.birthYear,
    category: categoryOf(d.birthYear, season.start_year, JSON.parse(season.settings || '{}').hd8),
    club: d.clubName,
    czeStdElo: d.czeStdElo || null,
    registration: d.registration,
    playerId: existing?.id ?? null,
    inSeason,
  };
  if (!confirm || inSeason) return c.json(preview);
  const id = existing?.id ?? (await createFromChesscz(c.env.DB, d));
  await addToSeason(c.env.DB, seasonId, id, { added: true });
  await logDecision(c.env.DB, { seasonId, kind: 'player', title: `Hráč přidán do sezóny z chess.cz: ${await playerLabel(c.env.DB, id)}, LOK ${lokId}`, playerId: id });
  return c.json({ ...preview, playerId: id, inSeason: true });
});

/** Candidates for a direct advancement by Elo from the cached club lists + season players (after the scan). */
async function eloCandidates(db: D1Database, L: LoadedSeason, clubs: Map<string, number | null>): Promise<EloPostupItem[]> {
  const y = L.season.start_year;
  const byLok = new Map(L.allPlayers.filter((p) => p.lok_id).map((p) => [p.lok_id!, p]));
  const clubName = new Map(L.allPlayers.filter((p) => p.club_id).map((p) => [p.club_id!, p.club_name]));
  const seen = new Set<number>();
  const out: EloPostupItem[] = [];
  const consider = (lokId: number, fullName: string, birthYear: number | null, elo: number, club: string | null, stale: boolean) => {
    if (seen.has(lokId)) return;
    seen.add(lokId);
    const p = byLok.get(lokId);
    if (p && eligibility(p) === 'out') return;
    const gender = p?.gender ?? guessGender(splitCrName(fullName).surname);
    const ok = eloPostup({ lokId, birthYear: p?.birth_year ?? birthYear, gender, elo }, L.settings, y);
    if (!ok) return;
    const cur = p ? L.postup.get(p.id) : undefined;
    out.push({
      lokId,
      playerId: p?.id ?? null,
      name: p ? playerName(p) : fullName,
      birthYear: p?.birth_year ?? birthYear,
      category: ok.category,
      club: p?.club_name ?? club,
      elo,
      limit: ok.limit,
      status: cur?.postup ? 'has' : p ? 'new' : 'new-player',
      current: cur?.postup ?? null,
      genderGuess: !p,
      stale,
    });
  };
  for (const [code, clubId] of clubs) {
    for (const m of (await cachedClub(db, code)) ?? []) consider(m.czeId, m.fullName, m.birthYear, m.czeStdElo ?? 0, clubId ? (clubName.get(clubId) ?? null) : null, false);
  }
  // Season players of the region whose chess.cz club is not one of the scanned: their last refreshed Elo.
  for (const p of L.players.values()) {
    const cz = chessczOf(p);
    if (p.lok_id && cz && eligibility(p) === 'in') consider(p.lok_id, playerName(p), p.birth_year, cz.czeStdElo || 0, p.club_name, true);
  }
  // Oldest category first (Junioři, HD 16, … HD 8), within it the highest Elo first.
  const catOrder = (c: string) => CATEGORIES.findIndex((x) => x.id === c);
  return out.sort((a, b) => catOrder(a.category) - catOrder(b.category) || b.elo - a.elo);
}

/** Bulk direct advancement by Elo, step 1: read the club lists of the region one club per request, then the candidates. */
postup.post('/:id/postup-elo/scan', async (c) => {
  const seasonId = Number(c.req.param('id'));
  const body = await c.req.json<{ term: '1.10' | '1.2'; clubsDone?: string[] }>();
  if (body.term !== '1.10' && body.term !== '1.2') fail(422, 'Termín 1.10 nebo 1.2');
  const L = await loadSeason(c.env.DB, seasonId);
  if (!Object.values(L.settings.ppElo).some(Boolean)) fail(422, 'Nejdřív nastavte Elo limity kategorií');
  const clubs = regionalClubs(L);
  const done = new Set(body.clubsDone ?? []);
  const next = [...clubs.keys()].find((k) => !done.has(k));
  if (next) {
    if (!(await getClubMembers(c.env.DB, next))) fail(503, await unavailableMessage(c.env.DB, 'chesscz', 'chess.cz'));
    done.add(next);
    return c.json({ done: false, clubsDone: [...done], total: clubs.size, remaining: clubs.size - done.size } satisfies EloScanStep);
  }
  return c.json({
    done: true,
    clubsDone: [...done],
    total: clubs.size,
    remaining: 0,
    items: await eloCandidates(c.env.DB, L, clubs),
    warning: eloTermWarning(body.term, L.season.start_year, today()),
  } satisfies EloScanStep);
});

/**
 * Step 2: set the chosen advancements. Never removes or changes an existing one. Players not in the records are read
 * from chess.cz one by one (rate limit) — the browser repeats the call with `remaining` until it is empty.
 */
postup.post('/:id/postup-elo/apply', async (c) => {
  const seasonId = Number(c.req.param('id'));
  const { term, items } = await c.req.json<{ term: '1.10' | '1.2'; items: { lokId: number; elo: number }[] }>();
  if (term !== '1.10' && term !== '1.2') fail(422, 'Termín 1.10 nebo 1.2');
  const started = Date.now();
  const applied: string[] = [];
  const skipped: string[] = [];
  let i = 0;
  for (; i < items.length && Date.now() - started < 15_000; i++) {
    const it = items[i];
    let p = await playerByLok(c.env.DB, it.lokId);
    if (!p) {
      const m = await getMember(c.env.DB, it.lokId);
      if (m.status === 'unavailable') break; // try again with the rest
      if (m.status === 'notfound') {
        skipped.push(`LOK ${it.lokId}: na chess.cz nenalezen`);
        continue;
      }
      if (m.data.gender === 'F') {
        skipped.push(`${m.data.fullName}: dívka (postupuje bez limitu)`);
        continue;
      }
      await createFromChesscz(c.env.DB, m.data);
      p = await playerByLok(c.env.DB, it.lokId);
    }
    // The advancement itself puts the player into the season (Hráči, end of the category in Pořadí).
    await addToSeason(c.env.DB, seasonId, p!.id, { postup: term, postupElo: it.elo });
    await logDecision(c.env.DB, { seasonId, kind: 'player', title: `Přímý postup: ${await playerLabel(c.env.DB, p!.id)} – ELO k ${term}. (Elo ${it.elo}, hromadně)`, playerId: p!.id });
    applied.push(playerName(p!));
  }
  return c.json({ applied, skipped, remaining: items.slice(i) });
});
