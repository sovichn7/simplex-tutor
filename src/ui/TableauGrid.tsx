// A simplex tableau as a table. Cells can be read-only or editable, column headers and row labels
// can be clickable (for choosing entering/leaving variables), and an extra column can be added
// (for the ratio test).

import type { CellStatus } from '../engine/checker';

export type Status = CellStatus | 'should-skip' | 'should-not-skip' | null;

export interface ExtraColumn {
  header: string;
  /** One value per constraint row (rows 1..m). */
  values: string[];
  /** Leave out to show the values read-only. */
  onChange?: (k: number, value: string) => void;
  statuses?: Status[];
}

interface Props {
  columns: readonly string[];
  /** One string per cell, row by row, with the RHS last. */
  values: string[][];
  editable?: boolean;
  onChange?: (i: number, j: number, value: string) => void;
  statuses?: Status[][];
  highlightCol?: number;
  highlightRow?: number;
  onPickColumn?: (j: number) => void;
  onPickRow?: (i: number) => void;
  extraColumn?: ExtraColumn;
  caption?: string;
}

const statusClass = (s: Status | undefined) => (s && s !== 'correct' ? 'cell-error' : s === 'correct' ? 'cell-ok' : '');

export function TableauGrid({
  columns,
  values,
  editable = false,
  onChange,
  statuses,
  highlightCol,
  highlightRow,
  onPickColumn,
  onPickRow,
  extraColumn,
  caption,
}: Props) {
  const rhs = columns.length;
  const headers = [...columns, 'RHS'];

  return (
    <div className="tableau-scroll">
      <table className="tableau">
        {caption && <caption>{caption}</caption>}
        <thead>
          <tr>
            <th className="row-label">Row</th>
            {headers.map((name, j) => {
              const pickable = onPickColumn && j > 0 && j < rhs;
              return (
                <th
                  key={name}
                  className={[j === rhs ? 'rhs' : '', j === highlightCol ? 'col-hl' : ''].join(' ')}
                  scope="col"
                >
                  {pickable ? (
                    <button type="button" className="pick" onClick={() => onPickColumn(j)}>
                      {name}
                    </button>
                  ) : (
                    name
                  )}
                </th>
              );
            })}
            {extraColumn && <th className="extra">{extraColumn.header}</th>}
          </tr>
        </thead>
        <tbody>
          {values.map((row, i) => (
            <tr key={i} className={i === highlightRow ? 'row-hl' : ''}>
              <th className="row-label" scope="row">
                {onPickRow && i > 0 ? (
                  <button type="button" className="pick" onClick={() => onPickRow(i)}>
                    {i}
                  </button>
                ) : (
                  i
                )}
              </th>
              {row.map((value, j) => {
                const cls = [
                  j === rhs ? 'rhs' : '',
                  j === highlightCol ? 'col-hl' : '',
                  i === highlightRow && j === highlightCol ? 'pivot-cell' : '',
                  statusClass(statuses?.[i]?.[j]),
                ].join(' ');
                return (
                  <td key={j} className={cls}>
                    {editable ? (
                      <input
                        value={value}
                        onChange={(e) => onChange?.(i, j, e.target.value)}
                        aria-label={`Row ${i}, ${headers[j]}`}
                        autoComplete="off"
                        spellCheck={false}
                        inputMode="text"
                      />
                    ) : (
                      value
                    )}
                  </td>
                );
              })}
              {extraColumn && (
                <td className={`extra ${statusClass(i > 0 ? extraColumn.statuses?.[i - 1] : null)}`}>
                  {i > 0 &&
                    (extraColumn.onChange ? (
                      <input
                        value={extraColumn.values[i - 1]}
                        onChange={(e) => extraColumn.onChange?.(i - 1, e.target.value)}
                        aria-label={`Row ${i}, ${extraColumn.header}`}
                        autoComplete="off"
                        spellCheck={false}
                      />
                    ) : (
                      extraColumn.values[i - 1]
                    ))}
                </td>
              )}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
