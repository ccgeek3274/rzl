import type { TableProps } from 'antd';
import type { ColumnType, FilterValue, SorterResult } from 'antd/es/table/interface';

/** Column filters and sort order of an AntD table with uncontrolled filters / sorters, as reported by its onChange. */
export type TableState<T> = { filters: Record<string, FilterValue | null>; sorter: SorterResult<T> | SorterResult<T>[] };
export const emptyTableState = <T,>(): TableState<T> => ({ filters: {}, sorter: [] });

/** onChange handler for the table that keeps its state. */
export const trackTable =
  <T,>(set: (s: TableState<T>) => void): TableProps<T>['onChange'] =>
  (_, filters, sorter) =>
    set({ filters, sorter });

const keyOf = <T,>(c: ColumnType<T>) => String(c.key ?? c.dataIndex ?? '');

/**
 * Rows as the table shows them (its column filters and sort applied, no paging) and a readable description
 * ("Kat.: HD 10; řazeno: Nar. sestupně"). Columns need a `key` (or dataIndex); `names` names columns whose title is not plain text.
 */
export function tableView<T>(rows: T[], columns: ColumnType<T>[], state: TableState<T>, names: Record<string, string> = {}): { rows: T[]; filter: string[] } {
  const name = (c: ColumnType<T>) => names[keyOf(c)] ?? (typeof c.title === 'string' ? c.title : keyOf(c));
  const desc: string[] = [];
  let out = rows;
  for (const c of columns) {
    const values = state.filters[keyOf(c)];
    if (!values?.length || !c.onFilter) continue;
    out = out.filter((r) => values.some((v) => c.onFilter!(v as never, r)));
    const text = values.map((v) => {
      const t = c.filters?.find((f) => f.value === v)?.text;
      return typeof t === 'string' ? t : String(v);
    });
    desc.push(`${name(c)}: ${text.join(', ')}`);
  }
  const sorter = (Array.isArray(state.sorter) ? state.sorter : [state.sorter]).find((s) => s.order);
  const col = sorter && columns.find((c) => keyOf(c) === String(sorter.columnKey ?? ''));
  const cmp = col && typeof col.sorter === 'function' ? col.sorter : null;
  if (sorter && col && cmp) {
    const sign = sorter.order === 'descend' ? -1 : 1;
    out = [...out].sort((a, b) => sign * cmp(a, b, sorter.order ?? undefined));
    desc.push(`řazeno: ${name(col)} ${sorter.order === 'descend' ? 'sestupně' : 'vzestupně'}`);
  }
  return { rows: out, filter: desc };
}
