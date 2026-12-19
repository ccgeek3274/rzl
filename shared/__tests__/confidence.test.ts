import { describe, expect, it } from 'vitest';
import { pairingConfidence } from '../confidence';

const cr = { name: 'Novák, Petr', lokId: 99001, birthYear: null, clubId: 4 };
const p = { name: 'Novák Petr', lokId: 99001, birthYear: 2012, clubId: 4, czName: 'Novák Petr' };

describe('pairingConfidence', () => {
  it('a candidate playing in the same round is ruled out', () =>
    expect(pairingConfidence({ how: null, sameRound: '3B', cr, player: p }).score).toBe(0));
  it('new player with LOK is sure', () => expect(pairingConfidence({ how: 'new', cr, player: p }).level).toBe('high'));
  it('new player whose LOK has another name on chess.cz needs a look', () =>
    expect(pairingConfidence({ how: 'new', cr, player: { ...p, czName: 'Dvořák Petr' } }).level).toBe('low'));
  it('new player without LOK is not sure', () =>
    expect(pairingConfidence({ how: 'new', cr: { ...cr, lokId: null }, player: { ...p, lokId: null } }).level).toBe('medium'));
  it('same LOK, same name, same club', () => expect(pairingConfidence({ how: 'lok', cr, player: p }).score).toBe(100));
  it('candidate without LOK by name only is low', () =>
    expect(pairingConfidence({ how: null, cr: { ...cr, lokId: null, clubId: 9 }, player: { ...p, lokId: null } }).level).toBe('low'));
  it('same name and birth year without LOK is medium', () =>
    expect(pairingConfidence({ how: null, cr: { ...cr, lokId: null, birthYear: 2012 }, player: { ...p, lokId: null } }).level).toBe('medium'));
  it('different birth year is low', () =>
    expect(pairingConfidence({ how: null, cr: { ...cr, lokId: null, birthYear: 2015 }, player: { ...p, lokId: null } }).level).toBe('low'));
  // A new LOK of a player without one (registration during the season): chess.cz's birth year for it vs. the app's.
  const czCr = { ...cr, birthYear: 2012, birthFromCz: true };
  it('chess.cz birth year matching the player without LOK adds confidence', () =>
    expect(pairingConfidence({ how: null, cr: czCr, player: { ...p, lokId: null, birthSource: 'cr' } }).score).toBe(100 - 15 + 10 + 5));
  it('chess.cz birth year different from the player is low', () =>
    expect(pairingConfidence({ how: null, cr: { ...czCr, birthYear: 2015 }, player: { ...p, lokId: null, birthSource: 'cr' } }).level).toBe('low'));
  it('both birth years from the same chess.cz record are no evidence', () =>
    expect(pairingConfidence({ how: 'lok', cr: czCr, player: { ...p, birthSource: 'chesscz' } }).factors.some((f) => f.text.startsWith('stejný rok'))).toBe(false));
  it('the record the player took the LOK from: shown before, year from chess.cz now – no evidence', () =>
    expect(
      pairingConfidence({ how: 'lok-cz', cr: czCr, player: { ...p, lokId: null, currentLokId: 99001, birthSource: 'chesscz' } }).factors.some((f) => f.text.startsWith('stejný rok')),
    ).toBe(false));
  it('same chess.cz record, but the chess-results card of an earlier instance agrees', () =>
    expect(
      pairingConfidence({ how: 'lok-cz', cr: czCr, player: { ...p, lokId: null, currentLokId: 99001, birthSource: 'chesscz', cardBirthYear: 2012 } }).factors.some((f) => f.delta === 10),
    ).toBe(true));
  it('same chess.cz record, the card says another year', () =>
    expect(pairingConfidence({ how: 'lok', cr: czCr, player: { ...p, birthSource: 'chesscz', cardBirthYear: 2013 } }).score).toBe(85));
});
