import type { LokHints } from './lokcheck';
// API shapes shared by worker and web.
import type { CrGame } from './chessresults';
import type { InstanceHow, InstanceStatus } from './identity';
import type { Category, RoundResult, SeasonSettings } from './rzl';

export type Severity = 'error' | 'warning' | 'info';

export type Issue = {
  key: string;
  type: 'round' | 'tournament' | 'club' | 'entry' | 'match' | 'override' | 'player' | 'duplicate' | 'gender';
  severity: Severity;
  title: string;
  detail?: string;
  acked?: boolean;
  refs: { tournamentId?: number; entryId?: number; playerId?: number; playerIds?: number[]; clubId?: number; instanceId?: number; gender?: string | null };
};

export type SeasonSummary = {
  id: number;
  name: string;
  startYear: number;
  seedTnr: number;
  discoveredAt: number | null;
  tournaments: number;
  fetched: number;
};

export type TournamentDto = {
  id: number;
  roundId: number;
  tnr: number;
  grp: string;
  linkName: string;
  title: string | null;
  crLastUpdate: string | null;
  roundsCount: number | null;
  playerCount: number | null;
  status: 'new' | 'fetched' | 'error';
  error: string | null;
  fetchedAt: number | null;
  /** A downloaded copy of the chess-results pages is stored (can be imported again without network). */
  hasRaw: boolean;
};

export type RoundDto = { id: number; ordinal: number; place: string; date: string | null };

export type SeasonDto = {
  id: number;
  name: string;
  startYear: number;
  seedTnr: number;
  settings: SeasonSettings;
  discoveredAt: number | null;
  rounds: RoundDto[];
  tournaments: TournamentDto[];
  issueCounts: Record<Severity, number>;
  /** Instances of the season waiting for a decision / for a check. */
  instanceCounts: { open: number; auto: number };
};

export type StandingDto = {
  playerId: number;
  /** Other names the player appears under in tournaments (name change, typos). */
  otherNames: string[];
  rank: number;
  tied: boolean;
  total: number;
  placementSum: number;
  nTournaments: number;
  results: Record<number, RoundResult>;
  name: string;
  lokId: number | null;
  gender: string | null;
  genderSource: string | null;
  birthYear: number | null;
  category: Category | null;
  marker: string;
  club: string | null;
  rzlElo: number | null;
  lokElo: number | null;
  lokRapidElo: number | null;
  /** Direct advancement: '1.10' | '1.2' | 'mcech' | 'mcr' (shared/postup.ts). */
  postup: string | null;
  /** Elo ČR standard of an Elo advancement. */
  postupElo: number | null;
  /** On an advancement place to KP within the category. */
  kp: boolean;
};

export type EntryDto = {
  id: number;
  snr: number;
  crName: string;
  crLokId: number | null;
  rtg: number | null;
  clubRaw: string;
  points: number;
  rank: number;
  pointsOverride: number | null;
  rankOverride: number | null;
  excluded: boolean;
  note: string | null;
  /** 'manual' = this row is assigned by hand, regardless of its instance. */
  match: string | null;
  /** Organizer's "do A" note removed from the name. */
  mark: string | null;
  instance: { id: number; status: InstanceStatus; reason: string | null } | null;
  games: CrGame[];
  rzlPoints: number;
  placement: number | null;
  eloDelta: number | null;
  eloAfter: number | null;
  player: { id: number; name: string; lokId: number | null; club: string | null; eligibility: 'in' | 'out' | null; birthYear: number | null; gender: string | null; genderSource: string | null } | null;
};

export type TournamentDetailDto = { tournament: TournamentDto; round: RoundDto; entries: EntryDto[] };

export type SeasonPlayerDto = {
  id: number;
  /** Other names the player appears under in tournaments (name change, typos). */
  otherNames: string[];
  lokId: number | null;
  surname: string;
  firstName: string;
  name: string;
  gender: string | null;
  genderSource: string | null;
  birthYear: number | null;
  birthSource: string | null;
  category: Category | null;
  clubId: number | null;
  club: string | null;
  clubLocked: boolean;
  regionOverride: 'in' | 'out' | null;
  eligibility: 'in' | 'out' | null;
  tournaments: number;
  rzlElo: number | null;
  chesscz: ChessczInfo | null;
  chessczAt: number | null;
  postup: string | null;
  postupElo: number | null;
  /** Added to the season by hand (from chess.cz). */
  added: boolean;
  note: string | null;
  issues: number;
};

export type PlayerDetailDto = {
  player: SeasonPlayerDto;
  instances: PlayerInstanceDto[];
  results: {
    entryId: number;
    seasonId: number;
    seasonName: string;
    tournamentId: number;
    linkName: string;
    date: string | null;
    group: string;
    crName: string;
    crLokId: number | null;
    clubRaw: string;
    rtg: number | null;
    points: number;
    rank: number;
    match: string | null;
    instanceId: number | null;
    excluded: boolean;
    eloBefore: number | null;
    eloDelta: number | null;
    eloAfter: number | null;
    /** RŽL points / placement of the row (null = not in the standings, e.g. outside the region or excluded). */
    rzl: { points: number; placement: number; counted: boolean } | null;
    games: PlayerGameDto[];
  }[];
};

/** One round of a tournament row: game, forfeit or bye, with the opponent as written in the tournament. */
export type PlayerGameDto = {
  round: number;
  kind: CrGame['kind'];
  color: 'w' | 'b' | null;
  score: number | null;
  oppName: string | null;
  oppRtg: number | null;
  oppPlayerId: number | null;
};

export type ClubDto = { id: number; name: string; fullName: string; region: 'in' | 'out' | null; note: string | null; aliases: string[]; players: number };

/** Short player info shown next to an instance. */
export type PlayerBriefDto = {
  id: number;
  name: string;
  lokId: number | null;
  birthYear: number | null;
  /** chesscz | cr | manual | null */
  birthSource: string | null;
  /** Birth year read from a chess-results player card of one of the player's instances (independent of chess.cz). */
  cardBirthYear: number | null;
  club: string | null;
  clubId: number | null;
  /** Name on chess.cz for the player's LOK. */
  czName: string | null;
  gender: string | null;
  genderSource: string | null;
  eligibility: 'in' | 'out' | null;
  instances: number;
};

/** An instance on the player card (all seasons). */
export type PlayerInstanceDto = {
  id: number;
  status: InstanceStatus;
  how: InstanceHow | null;
  reason: string | null;
  crName: string;
  lokId: number | null;
  club: string;
  birthYear: number | null;
  rows: number;
  firstDate: string | null;
  lastDate: string | null;
};

/** An instance on the "Párování" tab (season scope). */
export type InstanceDto = {
  id: number;
  status: InstanceStatus;
  how: InstanceHow | null;
  reason: string | null;
  crName: string;
  lokId: number | null;
  club: string;
  /** Club of the app the tournament's club spelling belongs to (to compare with the player's club). */
  clubId: number | null;
  birthYear: number | null;
  birthChecked: boolean;
  /** Birth year chess.cz registers under the instance's LOK (cached record; a registered player's card is not read). */
  czBirthYear: number | null;
  /** Round ordinal where the instance first appears in this season. */
  firstRound: number;
  /** Instance existed before this season (recycled). */
  recycled: boolean;
  rows: { entryId: number; tournamentId: number; linkName: string; round: number; grp: string; snr: number; rank: number; points: number; mark: string | null; manual: boolean }[];
  player: PlayerBriefDto | null;
  /**
   * The assigned player's LOK and club as of this instance: before it (an earlier instance exists) or as created from it
   * (`created`, the first of several instances). null = the player's only instance – shown as they are now.
   */
  before: { created: boolean; lokId: number | null; club: string | null; clubId: number | null } | null;
  /** What differs from the player's other instances / record ("oddíl: Vlašim → Benešov"). */
  changes: string[];
  /** sameRound: the candidate plays in the same round as this instance ("3B") – cannot be the same person. */
  candidates: { player: PlayerBriefDto; why: string; sameRound: string | null }[];
  /** Open instance whose LOK chess.cz registers under another name (no verdict yet): decide first whose the LOK is. */
  lokCheck: LokCheckDto | null;
};

export type LokCheckDto = {
  lokId: number;
  cz: { fullName: string; gender: string; birthYear: number | null; clubName: string | null; czeStdElo: number; czeRapidElo: number; registration: string | null };
  clubLoaded: boolean;
} & LokHints;

/** What is kept from chess.cz for a registered player (players.chesscz JSON). Elo 0 / missing = none. */
export type ChessczInfo = {
  fullName: string;
  birthYear: number | null;
  gender: string;
  clubName: string | null;
  clubId?: string | null; // chess.cz club code (for the Elo refresh by clubs)
  registration?: string;
  czeStdElo: number;
  czeRapidElo: number;
  fideId?: number;
  fideStdElo?: number;
  fideRapidElo?: number;
  fideBlitzElo?: number;
};

/** One decision / correction of the operator (Kontrola → Historie). */
export type HistoryDto = {
  id: number;
  at: number;
  kind: string; // pairing | lok | gender | entry | ack | club | player | merge
  title: string;
  detail: string | null;
  playerId: number | null;
  tournamentId: number | null;
  instanceId: number | null;
};

/** Candidate for a direct advancement by Elo (Nastavení → Postupy). */
export type EloPostupItem = {
  lokId: number;
  /** null = not in the records yet (added from chess.cz on confirm). */
  playerId: number | null;
  name: string;
  birthYear: number | null;
  category: Category;
  club: string | null;
  elo: number;
  limit: number;
  /** new = gets the advancement, new-player = also added from chess.cz, has = already has one (kept). */
  status: 'new' | 'new-player' | 'has';
  current: string | null;
  /** Gender only guessed from the surname (not in the records); checked on chess.cz on confirm. */
  genderGuess: boolean;
  /** Elo from the last refresh (the player's chess.cz club is not one of the region's), not from this scan. */
  stale: boolean;
};
export type EloScanStep = { done: boolean; clubsDone: string[]; total: number; remaining: number; items?: EloPostupItem[]; warning?: string | null };

/**
 * Source data for an independent recalculation of the standings (export "Podklady pro nezávislý výpočet"): every
 * tournament row as printed by chess-results, the operator's decisions (assignment, region, exclusion, corrections,
 * direct advancements) and the application's own results to compare with (`app*`).
 */
export type CalcDataDto = {
  season: { id: number; name: string; startYear: number };
  settings: Pick<SeasonSettings, 'bestN' | 'scoring' | 'hd8' | 'kp'>;
  rounds: { id: number; ordinal: number; place: string; date: string | null }[];
  tournaments: { id: number; roundId: number; grp: string; tnr: number }[];
  entries: {
    tournamentId: number;
    snr: number;
    crName: string;
    crLokId: number | null;
    crClub: string;
    /** Effective rank / points (a manual correction applied). */
    rank: number;
    points: number;
    /** Values from chess-results when corrected by hand. */
    crRank: number | null;
    crPoints: number | null;
    playerId: number | null;
    excluded: boolean;
    appPlacement: number | null;
    appCounted: boolean;
  }[];
  players: {
    id: number;
    name: string;
    gender: string | null;
    birthYear: number | null;
    lokId: number | null;
    club: string | null;
    region: 'in' | 'out' | null;
    regionBy: 'player' | 'club' | null;
    postup: string | null;
    postupElo: number | null;
  }[];
  /** The application's standings (overall order). */
  app: { playerId: number; rank: number; total: number; placementSum: number; nTournaments: number; category: Category | null; catRank: number; kp: boolean }[];
};
