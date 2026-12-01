import { useState } from 'react';
import { App, Button, Checkbox, Divider, Modal, Radio, Space, Switch, Typography } from 'antd';
import { DownloadOutlined } from '@ant-design/icons';
import type { Report } from './model';
import type { TabExport } from './reports';
import { renderReport, saveFiles, type Format, type OutFile } from './render';

/** Official sheet (layout of the league's PDF) offered next to the tab export. */
export type OfficialExport = { key: string; label: string; hint: string; build: () => Report };

type Props = {
  /** Dialog title, e.g. "Export pořadí". */
  title: string;
  tab: TabExport | null;
  /** Sets preselected (the current view). */
  defaultKeys?: string[];
  official?: OfficialExport[];
  /** Initial state of "podbarvit H/D". */
  fill?: boolean;
  disabled?: boolean;
};

export function ExportButton({ title, tab, defaultKeys, official = [], fill: fillDefault = false, disabled }: Props) {
  const { message } = App.useApp();
  const [open, setOpen] = useState(false);
  const [what, setWhat] = useState<string>('tab');
  const [format, setFormat] = useState<Format>('pdf');
  const [keys, setKeys] = useState<string[]>([]);
  const [separate, setSeparate] = useState(false);
  const [fill, setFill] = useState(fillDefault);
  const [option, setOption] = useState(false);
  const [current, setCurrent] = useState(false);
  const [busy, setBusy] = useState(false);

  const sets = tab?.sets ?? [];
  const isOfficial = what !== 'tab';
  const byView = !isOfficial && current && !!tab?.current;
  const show = () => {
    setKeys(defaultKeys?.filter((k) => sets.some((s) => s.key === k)) ?? sets.slice(0, 1).map((s) => s.key));
    setFill(fillDefault);
    setOption(tab?.option?.default ?? false);
    setCurrent(false);
    setOpen(true);
  };

  const run = async () => {
    setBusy(true);
    try {
      let files: OutFile[] = [];
      let zip = 'RZL';
      if (isOfficial) {
        const r = official.find((o) => o.key === what)!.build();
        files = await renderReport(r, format);
        zip = r.file;
      } else if (byView) {
        const r = tab!.current!({ fill });
        files = await renderReport(r, format);
        zip = r.file;
      } else if (tab) {
        const chosen = sets.filter((s) => keys.includes(s.key)).map((s) => s.key);
        const all = tab.build(chosen, { fill, option });
        zip = all.file;
        if (separate && chosen.length > 1) {
          for (const k of chosen) files.push(...(await renderReport(tab.build([k], { fill, option }), format)));
        } else files = await renderReport(all, format);
      }
      await saveFiles(files, zip);
      setOpen(false);
    } catch (e) {
      console.error(e);
      message.error(`Export se nepodařil: ${e instanceof Error ? e.message : e}`);
    } finally {
      setBusy(false);
    }
  };

  const multi = !isOfficial && !byView && keys.length > 1;
  const nFiles = isOfficial || byView ? 1 : format === 'csv' || separate ? keys.length : 1;
  const csvAllowed = !isOfficial;

  return (
    <>
      <Button icon={<DownloadOutlined />} onClick={show} disabled={disabled || !tab}>
        Export
      </Button>
      <Modal
        open={open}
        title={title}
        onCancel={() => setOpen(false)}
        onOk={run}
        okText={nFiles > 1 ? `Stáhnout (ZIP, ${nFiles} souborů)` : 'Stáhnout'}
        okButtonProps={{ loading: busy, disabled: !isOfficial && !byView && !keys.length }}
        cancelText="Zavřít"
        width={520}
      >
        {official.length > 0 && (
          <>
            <Radio.Group
              value={what}
              onChange={(e) => {
                setWhat(e.target.value);
                if (e.target.value !== 'tab' && format === 'csv') setFormat('pdf');
              }}
              style={{ display: 'flex', flexDirection: 'column', gap: 6 }}
            >
              <Radio value="tab">Tabulka bez výsledků jednotlivých turnajů</Radio>
              {official.map((o) => (
                <Radio key={o.key} value={o.key}>
                  {o.label} <Typography.Text type="secondary" style={{ fontSize: 12 }}>– {o.hint}</Typography.Text>
                </Radio>
              ))}
            </Radio.Group>
            <Divider style={{ margin: '12px 0' }} />
          </>
        )}
        <Space orientation="vertical" size={12} style={{ width: '100%' }}>
          <Space>
            <span style={{ width: 70, display: 'inline-block' }}>Formát</span>
            <Radio.Group
              value={format}
              onChange={(e) => setFormat(e.target.value)}
              optionType="button"
              options={[
                { value: 'pdf', label: 'PDF' },
                { value: 'xlsx', label: 'Excel' },
                ...(csvAllowed ? [{ value: 'csv', label: 'CSV' }] : []),
              ]}
            />
          </Space>
          {!isOfficial && tab?.current && (
            <Space size={8}>
              <Switch size="small" checked={current} onChange={setCurrent} /> Podle aktuálních filtrů a řazení
            </Space>
          )}
          {!isOfficial && !byView && sets.length > 1 && (
            <div>
              <div style={{ marginBottom: 4 }}>
                Sestavy{' '}
                <Button size="small" type="link" onClick={() => setKeys(sets.map((s) => s.key))}>
                  vše
                </Button>
                <Button size="small" type="link" onClick={() => setKeys([])}>
                  nic
                </Button>
              </div>
              <Checkbox.Group value={keys} onChange={(v) => setKeys(v as string[])} options={sets.map((s) => ({ value: s.key, label: s.label }))} />
            </div>
          )}
          {multi && format !== 'csv' && (
            <Radio.Group
              value={separate}
              onChange={(e) => setSeparate(e.target.value)}
              options={[
                { value: false, label: format === 'pdf' ? 'Jeden soubor (každá sestava od nové stránky)' : 'Jeden soubor (každá sestava na vlastním listu)' },
                { value: true, label: 'Samostatné soubory (ZIP)' },
              ]}
              style={{ display: 'flex', flexDirection: 'column', gap: 4 }}
            />
          )}
          {multi && format === 'csv' && <Typography.Text type="secondary">CSV = jeden soubor na sestavu (stáhne se ZIP).</Typography.Text>}
          {!isOfficial && !byView && tab?.option && (
            <Checkbox checked={option} onChange={(e) => setOption(e.target.checked)}>
              {tab.option.label}
            </Checkbox>
          )}
          {!isOfficial && format !== 'csv' && (
            <Checkbox checked={fill} onChange={(e) => setFill(e.target.checked)}>
              Podbarvit jména (kluci modře, holky žlutě)
            </Checkbox>
          )}
          {isOfficial && (
            <Typography.Text type="secondary" style={{ fontSize: 12 }}>
              Rozložení podle oficiálních PDF ligy: všechna kola, započtené výsledky velkým písmem, jména podbarvená – přímý postup červeně (Elo
              ve sloupci ELO), postupová místa zeleně (jen podle kategorií).
            </Typography.Text>
          )}
        </Space>
      </Modal>
    </>
  );
}
