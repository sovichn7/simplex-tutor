// A simplex tableau as a table. Cells can be read-only or editable, column headers and row labels
// can be clickable (for choosing entering/leaving variables or rows), and an extra column can be
// added (for the ratio test).

import { useContext } from 'react';
import type { CellStatus } from '../engine/checker';
import { isSkipValue } from './ratio';
import { Var } from './MathText';
import { KIND_LABEL, OriginalVariablesContext, variableKind, type VariableKind } from './variableKinds';

export type Status = CellStatus | 'should-skip' | 'should-not-skip' | null;

export interface ExtraColumn {
  header: string;
  /** One value per constraint row (rows 1..m). */
  values: string[];
  /** Leave out to show the values read-only. */
  onChange?: (k: number, value: string) => void;
  statuses?: Status[];
  /** If given, each row gets a Skip button (for rows with no ratio). A skipped row has the value '-'. */
  onToggleSkip?: (k: number) => void;
}

interface Props {
  columns: readonly string[];
  /** One string per cell, row by row, with the RHS last. */
  values: string[][];
  editable?: boolean;
  onChange?: (i: number, j: number, value: string) => void;
  statuses?: Status[][];
  highlightCol?: number;
  /** Index into `values` of a highlighted row (e.g. the pivot row). */
  highlightRow?: number;
  /** Indexes into `values` of selected rows (shown highlighted). */
  selectedRows?: readonly number[];
  onPickColumn?: (j: number) => void;
  /** Called with the index into `values`. Row 0 isn't clickable when `objectiveRow` is true. */
  onPickRow?: (i: number) => void;
  /** Labels in the Row column. Defaults to 0, 1, 2, ... */
  rowNumbers?: readonly number[];
  /** Whether values[0] is the objective row (drawn with a line under it, not clickable). Default true. */
  objectiveRow?: boolean;
  extraColumn?: ExtraColumn;
  caption?: string;
}

/** Shown numbers use a true minus sign (−3), which reads better than a hyphen. Inputs keep what was typed. */
const showNumber = (v: string) => v.replace(/^-/, '−');

const statusClass = (s: Status | undefined) => (s && s !== 'correct' ? 'cell-error' : s === 'correct' ? 'cell-ok' : '');

export function TableauGrid({
  columns,
  values,
  editable = false,
  onChange,
  statuses,
  highlightCol,
  highlightRow,
  selectedRows,
  onPickColumn,
  onPickRow,
  rowNumbers,
  objectiveRow = true,
  extraColumn,
  caption,
}: Props) {
  const rhs = columns.length;
  const headers = [...columns, 'RHS'];
  const label = (i: number) => rowNumbers?.[i] ?? i;
  // The x0 column (if present) can't be picked as an entering variable.
  const firstPickable = columns[0] === 'x0' ? 1 : 0;
  // Label and tint columns by kind (original / slack / temporary) when the page tells us how many
  // original variables there are.
  const originalCount = useContext(OriginalVariablesContext);
  const kinds: (VariableKind | null)[] = headers.map((name, j) =>
    originalCount === null || j === rhs ? null : variableKind(name, originalCount),
  );
  const kindClass = (j: number) => (kinds[j] ? `kind-${kinds[j]}` : '');

  return (
    <div className="tableau-scroll">
      <table className={`tableau ${objectiveRow ? 'has-objective' : ''}`}>
        {caption && <caption>{caption}</caption>}
        <thead>
          <tr>
            <th className="row-label">Row</th>
            {headers.map((name, j) => {
              const pickable = onPickColumn && j >= firstPickable && j < rhs;
              return (
                <th
                  key={name}
                  className={[j === rhs ? 'rhs' : '', j === highlightCol ? 'col-hl' : '', kindClass(j)].join(' ')}
                  scope="col"
                >
                  {pickable ? (
                    <button
                      type="button"
                      className="pick choose"
                      title={`Choose ${name}`}
                      aria-label={`Choose ${name}`}
                      onClick={() => onPickColumn(j)}
                    >
                      <Var name={name} />
                    </button>
                  ) : (
                    <Var name={name} />
                  )}
                  {kinds[j] && kinds[j] !== 'objective' && (
                    <span className="var-kind">{KIND_LABEL[kinds[j]!]}</span>
                  )}
                </th>
              );
            })}
            {extraColumn && <th className="extra">{extraColumn.header}</th>}
          </tr>
        </thead>
        <tbody>
          {values.map((row, i) => {
            const selected = selectedRows?.includes(i) ?? false;
            const rowPickable = onPickRow && (!objectiveRow || i > 0);
            return (
              <tr key={i} className={[i === highlightRow ? 'row-hl' : '', selected ? 'row-selected' : ''].join(' ')}>
                <th className="row-label" scope="row">
                  {rowPickable && selectedRows ? (
                    // Toggle (select several rows)
                    <button
                      type="button"
                      className={`pick ${selected ? 'picked' : ''}`}
                      aria-pressed={selected}
                      onClick={() => onPickRow(i)}
                    >
                      {label(i)}
                    </button>
                  ) : rowPickable ? (
                    // Single choice (leaving row)
                    <button
                      type="button"
                      className="pick choose"
                      title={`Choose row ${label(i)}`}
                      aria-label={`Choose row ${label(i)}`}
                      onClick={() => onPickRow(i)}
                    >
                      Row {label(i)}
                    </button>
                  ) : (
                    label(i)
                  )}
                </th>
                {row.map((value, j) => {
                  const cls = [
                    j === rhs ? 'rhs' : '',
                    j === highlightCol ? 'col-hl' : '',
                    i === highlightRow && j === highlightCol ? 'pivot-cell' : '',
                    kindClass(j),
                    statusClass(statuses?.[i]?.[j]),
                  ].join(' ');
                  return (
                    <td key={j} className={cls}>
                      {editable ? (
                        <input
                          value={value}
                          onChange={(e) => onChange?.(i, j, e.target.value)}
                          aria-label={`Row ${label(i)}, ${headers[j]}`}
                          autoComplete="off"
                          spellCheck={false}
                        />
                      ) : (
                        showNumber(value)
                      )}
                    </td>
                  );
                })}
                {extraColumn && (
                  <td className={`extra ${statusClass(i > 0 ? extraColumn.statuses?.[i - 1] : null)}`}>
                    {i > 0 && <ExtraCell column={extraColumn} k={i - 1} rowLabel={label(i)} />}
                  </td>
                )}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

/** One cell of the extra (ratio) column: read-only text, or an input with an optional Skip button. */
function ExtraCell({ column, k, rowLabel }: { column: ExtraColumn; k: number; rowLabel: number }) {
  const value = column.values[k];
  const skipped = isSkipValue(value);
  if (!column.onChange) {
    return <>{skipped ? <span className="no-ratio">no ratio</span> : showNumber(value)}</>;
  }
  return (
    <span className="ratio-cell">
      {skipped ? (
        <span className="no-ratio">no ratio</span>
      ) : (
        <input
          value={value}
          onChange={(e) => column.onChange?.(k, e.target.value)}
          aria-label={`Row ${rowLabel}, ${column.header}`}
          autoComplete="off"
          spellCheck={false}
        />
      )}
      {column.onToggleSkip && (
        <button
          type="button"
          className="skip"
          aria-pressed={skipped}
          aria-label={skipped ? `Give row ${rowLabel} a ratio` : `Row ${rowLabel} has no ratio`}
          onClick={() => column.onToggleSkip?.(k)}
        >
          {skipped ? 'Undo' : 'Skip'}
        </button>
      )}
    </span>
  );
}
