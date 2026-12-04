import { useEffect, useState } from 'react';
import { App, Button, Checkbox, Divider, Modal, Radio, Space, Switch, Typography } from 'antd';
import type { ExportProps } from './ExportButton';
import { renderReport, saveFiles, type Format, type OutFile } from './render';

/** The export dialog (loaded on the first click of Export); `openSignal` increments on every click. */
export default function ExportDialog({ title, tab, defaultKeys, official = [], calc, fill: fillDefault = false, openSignal }: ExportProps & { openSignal: number }) {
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
  const isCalc = what === 'calc';
  const isOfficial = what !== 'tab' && !isCalc;
  const byView = !isOfficial && current && !!tab?.current;
  const show = () => {
    setKeys(defaultKeys?.filter((k) => sets.some((s) => s.key === k)) ?? sets.slice(0, 1).map((s) => s.key));
    setFill(fillDefault);
    setOption(tab?.option?.default ?? false);
    setCurrent(false);
    setOpen(true);
  };
  useEffect(show, [openSignal]);

  const run = async () => {
    setBusy(true);
    try {
      let files: OutFile[] = [];
      let zip = 'RZL';
      if (isCalc) {
        files = [await calc!.build()];
      } else if (isOfficial) {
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
  const nFiles = isCalc || isOfficial || byView ? 1 : format === 'csv' || separate ? keys.length : 1;
  const csvAllowed = !isOfficial;

  return (
    <>
      <Modal
        open={open}
        title={title}
        onCancel={() => setOpen(false)}
        onOk={run}
        okText={nFiles > 1 ? `Stáhnout (ZIP, ${nFiles} souborů)` : 'Stáhnout'}
        okButtonProps={{ loading: busy, disabled: !isCalc && !isOfficial && !byView && !keys.length }}
        cancelText="Zavřít"
        width={520}
      >
        {(official.length > 0 || calc) && (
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
              {calc && (
                <Radio value="calc">
                  {calc.label} <Typography.Text type="secondary" style={{ fontSize: 12 }}>– {calc.hint}</Typography.Text>
                </Radio>
              )}
            </Radio.Group>
            <Divider style={{ margin: '12px 0' }} />
          </>
        )}
        {isCalc ? (
          <Typography.Paragraph type="secondary" style={{ fontSize: 12, marginBottom: 0 }}>
            Jeden soubor XLSX pro LibreOffice Calc (funguje i Excel): všechny řádky turnajů tak, jak jsou na chess-results, rozhodnutí
            (přiřazení hráčů, region, vyřazení, ruční opravy, přímé postupy) a nastavení sezóny. Pořadí – celkové a na samostatných listech
            podle kategorií – v něm spočítají vzorce tabulkového procesoru a porovnají ho s výsledkem aplikace (sloupec Shoda).
          </Typography.Paragraph>
        ) : (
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
        )}
      </Modal>
    </>
  );
}
