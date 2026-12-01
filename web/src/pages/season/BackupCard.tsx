import { Alert, Button, Card, Space, Table, Typography } from 'antd';
import { CloudUploadOutlined, DownloadOutlined } from '@ant-design/icons';
import { useQuery } from '@tanstack/react-query';
import { api } from '../../lib/api';
import { useAction } from '../../lib/hooks';

type BackupInfo = { key: string; bytes: number; uploaded: string };
type BackupStatus = { configured: boolean; missing: string[]; backups: BackupInfo[]; maxAgeDays: number };

const fmt = (iso: string) => new Date(iso).toLocaleString('cs-CZ', { day: 'numeric', month: 'numeric', year: 'numeric', hour: '2-digit', minute: '2-digit' });

/** Nastavení → Zálohy: dump the production database to R2 by hand, list and download the dumps. */
export function BackupCard() {
  const status = useQuery({ queryKey: ['backups'], queryFn: () => api.get<BackupStatus>('/backups') });
  const run = useAction(() => api.post<BackupInfo>('/backups'), (r) => `Záloha uložena (${Math.round(r.bytes / 1024)} kB)`);
  const s = status.data;
  const last = s?.backups[0];
  return (
    <Card
      title="Zálohy databáze"
      style={{ marginTop: 16 }}
      extra={
        <Button type="primary" icon={<CloudUploadOutlined />} loading={run.isPending} disabled={!s?.configured} onClick={() => run.mutate(undefined, { onSuccess: () => status.refetch() })}>
          Zálohovat teď
        </Button>
      }
    >
      {s && !s.configured && <Alert type="warning" showIcon title={`Záloha není nastavená: chybí ${s.missing.join(', ')}.`} style={{ marginBottom: 12 }} />}
      <Typography.Paragraph type="secondary" style={{ fontSize: 12 }}>
        Celá databáze jako SQL do úložiště Cloudflare R2 (zálohy starší {s?.maxAgeDays ?? 180} dní se mažou, nejnovější zůstane vždy). Zálohujte
        před většími zásahy (nová sezóna, hromadné úpravy). Navíc Cloudflare umí vrátit celou databázi až 30 dní zpět (Time Travel).
        {last && (
          <>
            {' '}
            Poslední záloha: <b>{fmt(last.uploaded)}</b>.
          </>
        )}
      </Typography.Paragraph>
      <Table<BackupInfo>
        size="small"
        rowKey="key"
        loading={status.isLoading}
        dataSource={s?.backups ?? []}
        pagination={{ pageSize: 5, hideOnSinglePage: true }}
        locale={{ emptyText: 'Zatím žádná záloha' }}
        columns={[
          { title: 'Kdy', render: (_, b) => fmt(b.uploaded) },
          { title: 'Velikost', align: 'right', width: 90, render: (_, b) => `${Math.round(b.bytes / 1024)} kB` },
          {
            title: '',
            width: 110,
            render: (_, b) => (
              <Space>
                <Button size="small" icon={<DownloadOutlined />} href={`/api/v1/backups/file?key=${encodeURIComponent(b.key)}`}>
                  Stáhnout
                </Button>
              </Space>
            ),
          },
        ]}
      />
    </Card>
  );
}
