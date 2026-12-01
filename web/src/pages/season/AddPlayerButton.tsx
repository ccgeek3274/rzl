import { useState } from 'react';
import { Alert, Button, Descriptions, InputNumber, Modal, Space, Typography } from 'antd';
import { UserAddOutlined } from '@ant-design/icons';
import { CATEGORIES } from '../../../../shared/rzl';
import { api } from '../../lib/api';
import { useAction, usePlayerDrawer } from '../../lib/hooks';

type Preview = {
  lokId: number;
  name: string;
  gender: 'M' | 'F';
  birthYear: number | null;
  category: string | null;
  club: string | null;
  czeStdElo: number | null;
  registration: string;
  playerId: number | null;
  inSeason: boolean;
};

/** Hráči → "Přidat hráče z chess.cz": by LOK, e.g. a direct advancement who has not played yet. */
export function AddPlayerButton({ seasonId }: { seasonId: number }) {
  const drawer = usePlayerDrawer();
  const [open, setOpen] = useState(false);
  const [lok, setLok] = useState<number | null>(null);
  const [preview, setPreview] = useState<Preview | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const add = useAction((lokId: number) => api.post<Preview>(`/seasons/${seasonId}/players/add`, { lokId, confirm: true }), (r) => `Přidán: ${r.name}`);

  const load = async () => {
    if (!lok) return;
    setError(null);
    setPreview(null);
    setLoading(true);
    try {
      setPreview(await api.post<Preview>(`/seasons/${seasonId}/players/add`, { lokId: lok }));
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoading(false);
    }
  };
  const close = () => {
    setOpen(false);
    setPreview(null);
    setError(null);
    setLok(null);
  };

  return (
    <>
      <Button icon={<UserAddOutlined />} onClick={() => setOpen(true)}>
        Přidat hráče z chess.cz
      </Button>
      <Modal
        open={open}
        title="Přidat hráče z chess.cz"
        onCancel={close}
        cancelText="Zavřít"
        okText={preview?.inSeason ? 'Otevřít kartu' : 'Přidat do sezóny'}
        okButtonProps={{ disabled: !preview, loading: add.isPending }}
        onOk={() => {
          if (!preview) return;
          if (preview.inSeason) {
            drawer.open(preview.playerId!);
            close();
          } else
            add.mutate(preview.lokId, {
              onSuccess: (r) => {
                close();
                if (r.playerId) drawer.open(r.playerId);
              },
            });
        }}
      >
        <Typography.Paragraph type="secondary" style={{ fontSize: 12 }}>
          Pro hráče, který v sezóně zatím nehrál (např. má přímý postup). Údaje se převezmou z chess.cz; v pořadí se objeví až s výsledkem
          nebo s přímým postupem (na konci kategorie).
        </Typography.Paragraph>
        <Space.Compact>
          <InputNumber
            autoFocus
            placeholder="LOK (registrace)"
            value={lok}
            onChange={(v) => setLok(v)}
            onPressEnter={load}
            controls={false}
            style={{ width: 180 }}
          />
          <Button type="primary" onClick={load} loading={loading} disabled={!lok}>
            Načíst
          </Button>
        </Space.Compact>
        {error && <Alert type="error" showIcon title={error} style={{ marginTop: 12 }} />}
        {preview && (
          <>
            <Descriptions size="small" bordered column={2} style={{ marginTop: 12 }}>
              <Descriptions.Item label="Jméno" span={2}>
                <b>{preview.name}</b>
              </Descriptions.Item>
              <Descriptions.Item label="Nar.">{preview.birthYear ?? '?'}</Descriptions.Item>
              <Descriptions.Item label="Kategorie">{CATEGORIES.find((c) => c.id === preview.category)?.label ?? '?'}</Descriptions.Item>
              <Descriptions.Item label="Pohlaví">{preview.gender === 'F' ? 'D' : 'H'}</Descriptions.Item>
              <Descriptions.Item label="Elo ČR">{preview.czeStdElo ?? '–'}</Descriptions.Item>
              <Descriptions.Item label="Oddíl" span={2}>
                {preview.club ?? '–'}
              </Descriptions.Item>
              <Descriptions.Item label="Registrace" span={2}>
                {preview.registration}
              </Descriptions.Item>
            </Descriptions>
            {preview.inSeason ? (
              <Alert type="info" showIcon title="Hráč už v sezóně je." style={{ marginTop: 12 }} />
            ) : preview.playerId ? (
              <Alert type="info" showIcon title="Hráč je v evidenci (z jiné sezóny) – jen se přidá do této sezóny." style={{ marginTop: 12 }} />
            ) : null}
          </>
        )}
      </Modal>
    </>
  );
}
