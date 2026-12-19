export { fmtNum } from '../../../shared/text';

export function fmtDate(d: string | null | undefined): string {
  if (!d) return '';
  const [y, m, day] = d.split('-').map(Number);
  return `${day}.${m}.${y}`;
}

export function fmtTs(ts: number | null | undefined): string {
  if (!ts) return '';
  const d = new Date(ts);
  return `${d.getDate()}.${d.getMonth() + 1}.${d.getFullYear()} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

export const REGION_LABEL: Record<string, string> = { in: 'V regionu', out: 'Mimo region' };
export const INSTANCE_STATUS: Record<string, { label: string; color: string; hint: string }> = {
  open: { label: 'k rozhodnutí', color: 'red', hint: 'Není jasné, komu instance patří – vyberte hráče nebo založte nového' },
  auto: { label: 'ke kontrole', color: 'orange', hint: 'Přiřazeno automaticky – po ověření potvrďte' },
  ok: { label: 'potvrzeno', color: 'green', hint: 'Přiřazení ověřeno' },
};
export const INSTANCE_HOW: Record<string, string> = {
  new: 'nový hráč',
  lok: 'podle LOK',
  'lok-instance': 'podle LOK z jiného turnaje',
  'lok-cz': 'nové LOK, na chess.cz stejné jméno',
  manual: 'ručně',
  legacy: 'převedeno z dřívějška',
};
