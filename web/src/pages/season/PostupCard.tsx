import { useState } from 'react';
import { Alert, App, Button, Card, Modal, Progress, Space, Table, Tag, Tooltip, Typography } from 'antd';
import { ThunderboltOutlined } from '@ant-design/icons';
import { postupLabel } from '../../../../shared/postup';
import { CATEGORIES } from '../../../../shared/rzl';
import type { EloPostupItem, EloScanStep, SeasonPlayerDto } from '../../../../shared/types';
import { api } from '../../lib/api';
import { useInvalidateAll, usePlayerDrawer, useSeasonPlayers } from '../../lib/hooks';
import { PlayerName } from '../../components/PlayerName';

const catLabel = (id: string | null) => CATEGORIES.find((c) => c.id === id)?.label ?? '?';
const STATUS: Record<EloPostupItem['status'], { color: string; text: string }> = {
  new: { color: 'red', text: 'nový přímý postup' },
  'new-player': { color: 'volcano', text: 'nový – přidat z chess.cz' },
  has: { color: 'default', text: 'už má postup' },
};

/** Nastavení → Přímé postupy: who has one, and the bulk determination by Elo. */
export function PostupCard({ seasonId }: { seasonId: number }) {
  const { data = [] } = useSeasonPlayers(seasonId);
  const drawer = usePlayerDrawer();
  const pp = data.filter((p) => p.postup).sort((a, b) => (a.category ?? 'Z').localeCompare(b.category ?? 'Z') || a.name.localeCompare(b.name, 'cs'));
  return (
    <Card
      title="Přímé postupy"
      style={{ marginTop: 16 }}
      extra={
        <Space>
          <EloPostupButton seasonId={seasonId} term="1.10" />
          <EloPostupButton seasonId={seasonId} term="1.2" />
        </Space>
      }
    >
      <Table<SeasonPlayerDto>
        size="small"
        rowKey="id"
        pagination={false}
        dataSource={pp}
        locale={{ emptyText: 'Zatím nikdo – nastavte v kartě hráče, nebo hromadně podle Ela.' }}
        onRow={(p) => ({ onClick: () => drawer.open(p.id), style: { cursor: 'pointer' } })}
        columns={[
          { title: 'Hráč', render: (_, p) => <PlayerName strong name={p.name} gender={p.gender} genderSource={p.genderSource} /> },
          { title: 'Kat.', width: 80, render: (_, p) => catLabel(p.category) },
          { title: 'Důvod', width: 110, render: (_, p) => postupLabel(p.postup) },
          { title: 'Elo', width: 70, align: 'right', render: (_, p) => p.postupElo ?? '' },
          { title: 'Turnajů', width: 80, align: 'right', render: (_, p) => p.tournaments || <span className="muted">zatím nehrál</span> },
          { title: 'Region', width: 90, render: (_, p) => (p.eligibility === 'in' ? <span className="muted">ano</span> : <Tag color="orange">{p.eligibility === 'out' ? 'mimo' : '?'}</Tag>) },
        ]}
      />
    </Card>
  );
}

type Phase = { kind: 'scan'; done: number; total: number } | { kind: 'preview'; items: EloPostupItem[]; warning?: string | null } | { kind: 'apply'; done: number; total: number };

/** "Určit podle Ela k 1.10. / 1.2.": read the region's club lists from chess.cz, preview, confirm. */
function EloPostupButton({ seasonId, term }: { seasonId: number; term: '1.10' | '1.2' }) {
  const { message } = App.useApp();
  const invalidate = useInvalidateAll();
  const [phase, setPhase] = useState<Phase | null>(null);
  const [chosen, setChosen] = useState<number[]>([]);
  const [error, setError] = useState<string | null>(null);

  const scan = async () => {
    setError(null);
    setPhase({ kind: 'scan', done: 0, total: 0 });
    try {
      let clubsDone: string[] = [];
      for (;;) {
        const r = await api.post<EloScanStep>(`/seasons/${seasonId}/postup-elo/scan`, { term, clubsDone });
        clubsDone = r.clubsDone;
        if (r.done) {
          const items = r.items ?? [];
          setChosen(items.filter((i) => i.status !== 'has').map((i) => i.lokId));
          setPhase({ kind: 'preview', items, warning: r.warning });
          return;
        }
        setPhase({ kind: 'scan', done: r.total - r.remaining, total: r.total });
      }
    } catch (e) {
      setError((e as Error).message);
      setPhase(null);
    }
  };

  const apply = async (items: EloPostupItem[]) => {
    let rest = items.filter((i) => chosen.includes(i.lokId)).map((i) => ({ lokId: i.lokId, elo: i.elo }));
    const total = rest.length;
    const skipped: string[] = [];
    setPhase({ kind: 'apply', done: 0, total });
    try {
      while (rest.length) {
        const r = await api.post<{ applied: string[]; skipped: string[]; remaining: { lokId: number; elo: number }[] }>(`/seasons/${seasonId}/postup-elo/apply`, { term, items: rest });
        skipped.push(...r.skipped);
        if (r.remaining.length === rest.length) throw new Error('chess.cz není dostupné, zkuste to za chvíli');
        rest = r.remaining;
        setPhase({ kind: 'apply', done: total - rest.length, total });
      }
      message.success(`Přímý postup ELO k ${term}. nastaven: ${total - skipped.length} hráčů`);
      if (skipped.length) Modal.info({ title: 'Přeskočeno', content: skipped.join('\n') });
      setPhase(null);
    } catch (e) {
      setError((e as Error).message);
      setPhase(null);
    } finally {
      invalidate();
    }
  };

  const preview = phase?.kind === 'preview' ? phase : null;
  return (
    <>
      <Tooltip title={`Načte z chess.cz členy oddílů regionu a navrhne přímý postup chlapcům s Elem ČR (standard) aspoň na limit kategorie. Pusťte po vydání listiny k ${term}.`}>
        <Button icon={<ThunderboltOutlined />} onClick={scan} loading={phase?.kind === 'scan'}>
          Podle Ela k {term}.
        </Button>
      </Tooltip>
      {error && <Alert type="error" showIcon closable onClose={() => setError(null)} title={error} style={{ marginTop: 8 }} />}
      <Modal
        open={!!phase}
        width={900}
        title={`Přímý postup podle Ela k ${term}.`}
        onCancel={() => phase?.kind === 'preview' && setPhase(null)}
        closable={phase?.kind === 'preview'}
        mask={{ closable: false }}
        okText={`Nastavit postup (${chosen.length})`}
        okButtonProps={{ disabled: !preview || !chosen.length, loading: phase?.kind === 'apply' }}
        cancelButtonProps={{ disabled: phase?.kind !== 'preview' }}
        cancelText="Zavřít"
        onOk={() => preview && apply(preview.items)}
      >
        {phase?.kind === 'scan' && (
          <>
            <Typography.Paragraph>Načítám seznamy členů oddílů regionu z chess.cz (jeden dotaz na oddíl)…</Typography.Paragraph>
            <Progress percent={phase.total ? Math.round((100 * phase.done) / phase.total) : 0} format={() => `${phase.done} / ${phase.total || '?'}`} />
          </>
        )}
        {phase?.kind === 'apply' && <Progress percent={phase.total ? Math.round((100 * phase.done) / phase.total) : 0} format={() => `${phase.done} / ${phase.total}`} />}
        {preview && (
          <>
            {preview.warning && <Alert type="warning" showIcon title={preview.warning} style={{ marginBottom: 12 }} />}
            <Typography.Paragraph type="secondary" style={{ fontSize: 12 }}>
              Chlapci z oddílů regionu s Elem ČR (standard) aspoň na limit své kategorie. Nastaví se zaškrtnutým; stávající postupy se nemění ani
              neodebírají. Hráči, kteří v evidenci nejsou, se přidají z chess.cz (dívku podle chess.cz přeskočí).
            </Typography.Paragraph>
            <Table<EloPostupItem>
              size="small"
              rowKey="lokId"
              pagination={false}
              scroll={{ y: 420 }}
              dataSource={preview.items}
              locale={{ emptyText: 'Nikdo nesplňuje limit.' }}
              rowSelection={{
                selectedRowKeys: chosen,
                onChange: (k) => setChosen(k as number[]),
                getCheckboxProps: (i) => ({ disabled: i.status === 'has' }),
              }}
              columns={[
                {
                  title: 'Hráč',
                  render: (_, i) => (
                    <>
                      <b>{i.name}</b>
                      {i.genderGuess && <span className="muted"> (pohlaví ověří chess.cz)</span>}
                    </>
                  ),
                },
                { title: 'LOK', dataIndex: 'lokId', width: 70 },
                { title: 'Nar.', dataIndex: 'birthYear', width: 60 },
                { title: 'Kat.', width: 70, render: (_, i) => catLabel(i.category) },
                { title: 'Oddíl', dataIndex: 'club', width: 120, ellipsis: true },
                {
                  title: 'Elo / limit',
                  width: 100,
                  align: 'right',
                  render: (_, i) => (
                    <Tooltip title={i.stale ? 'Elo z poslední aktualizace (oddíl hráče na chess.cz není mezi oddíly regionu)' : 'Elo ČR standard z chess.cz'}>
                      <b>{i.elo}</b> <span className="muted">/ {i.limit}</span>
                      {i.stale ? ' *' : ''}
                    </Tooltip>
                  ),
                },
                { title: 'Stav', width: 170, render: (_, i) => <Tag color={STATUS[i.status].color}>{i.status === 'has' ? `má ${postupLabel(i.current)}` : STATUS[i.status].text}</Tag> },
              ]}
            />
          </>
        )}
      </Modal>
    </>
  );
}
