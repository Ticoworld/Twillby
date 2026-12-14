import React from 'react';

/** The few shared pieces every workspace is built from: a number with its definition on demand, a table that becomes rows on a phone, and a status. */
export function Info({label, children}: {label: string; children: React.ReactNode}) {
  return <details className="kinfo" onKeyDown={e => { if (e.key === 'Escape') (e.currentTarget as HTMLDetailsElement).open = false; }}>
    <summary aria-label={'About ' + label} title={'About ' + label}>i</summary><p>{children}</p></details>;
}

export function Metric({label, value, sub, info, tone, na}: {label: string; value: React.ReactNode; sub?: React.ReactNode; info?: React.ReactNode; tone?: 'good'; na?: boolean}) {
  return <div className={'metric' + (tone ? ' ' + tone : '')}>
    <span className="metric-l">{label}{info && <Info label={label}>{info}</Info>}</span>
    <b className={'metric-v num' + (na ? ' na' : '')}>{value}</b>
    {sub && <small>{sub}</small>}
  </div>;
}

export function Status({tone, children}: {tone: 'good' | 'wait' | 'bad' | 'off'; children: React.ReactNode}) {
  return <span className={'st-pill ' + tone}>{children}</span>;
}

/** Cells carry their column name so a phone can show each row as a labelled card. */
export function Table({label, head, children}: {label: string; head: string[]; children: React.ReactNode}) {
  return <div className="dt-wrap"><table className="dt" aria-label={label}>
    <thead><tr>{head.map((h, i) => <th key={h || i} scope="col">{h || <span className="vh">Actions</span>}</th>)}</tr></thead>
    <tbody>{children}</tbody>
  </table></div>;
}
