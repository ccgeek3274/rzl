import { lazy, Suspense, useState } from 'react';
import { Button } from 'antd';
import { DownloadOutlined } from '@ant-design/icons';
import type { Report } from './model';
import type { TabExport } from './reports';
import type { OutFile } from './render';

/** Official sheet (layout of the league's PDF) offered next to the tab export. */
export type OfficialExport = { key: string; label: string; hint: string; build: () => Report };

export type CalcExport = { label: string; hint: string; build: () => Promise<OutFile> };

export type ExportProps = {
  /** Dialog title, e.g. "Export pořadí". */
  title: string;
  tab: TabExport | null;
  /** Sets preselected (the current view). */
  defaultKeys?: string[];
  official?: OfficialExport[];
  /** Source data with formulas for an independent recalculation: one XLSX, no options (calcWorkbook.ts). */
  calc?: CalcExport;
  /** Initial state of "podbarvit H/D". */
  fill?: boolean;
  disabled?: boolean;
};

// The dialog (and the renderers behind it) loads on the first click, not with the page.
const ExportDialog = lazy(() => import('./ExportDialog'));

export function ExportButton(props: ExportProps) {
  const [opened, setOpened] = useState(0);
  return (
    <>
      <Button icon={<DownloadOutlined />} onClick={() => setOpened((n) => n + 1)} disabled={props.disabled || !props.tab}>
        Export
      </Button>
      {opened > 0 && (
        <Suspense fallback={null}>
          <ExportDialog {...props} openSignal={opened} />
        </Suspense>
      )}
    </>
  );
}
