'use client';

import { useEffect, useRef, useState } from 'react';

/** 'YYYY-MM-DD' → 'DD/MM/YYYY' */
export const toDmy = (ymd: string) => (ymd ? `${ymd.slice(8, 10)}/${ymd.slice(5, 7)}/${ymd.slice(0, 4)}` : '');

/** 'DD/MM/YYYY' → 'YYYY-MM-DD', or null when it isn't a real calendar date. */
export function parseDmy(text: string): string | null {
  const m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(text);
  if (!m) return null;
  const [, d, mo, y] = m;
  const dt = new Date(Date.UTC(+y, +mo - 1, +d));
  if (+y < 1900 || dt.getUTCFullYear() !== +y || dt.getUTCMonth() !== +mo - 1 || dt.getUTCDate() !== +d) return null;
  return `${y}-${mo}-${d}`;
}

/** Keeps only digits and inserts the slashes: 30112026 → 30/11/2026 */
function mask(raw: string): string {
  const d = raw.replace(/\D/g, '').slice(0, 8);
  return d.slice(0, 2) + (d.length > 2 ? '/' + d.slice(2, 4) : '') + (d.length > 4 ? '/' + d.slice(4) : '');
}

interface Props {
  id: string;
  /** 'YYYY-MM-DD' or '' */
  value: string;
  onChange?: (ymd: string) => void;
  /** Form field name; submits the value as YYYY-MM-DD (for plain GET/POST forms). */
  name?: string;
  min?: string;
  max?: string;
  minMessage?: string;
  maxMessage?: string;
  required?: boolean;
  className?: string;
  disabled?: boolean;
}

/** Typeable DD/MM/YYYY date field with a calendar button and inline validation. */
export default function DateInput({ id, value, onChange, name, min, max, minMessage, maxMessage, required, className, disabled }: Props) {
  const [text, setText] = useState(toDmy(value));
  const [touched, setTouched] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  // Follow outside changes (e.g. form reset) without clobbering half-typed text.
  useEffect(() => {
    if ((parseDmy(text) ?? '') !== value) { setText(toDmy(value)); setTouched(false); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value]);

  const ymd = parseDmy(text);
  const error = !text
    ? (required ? 'Enter a date.' : '')
    : !ymd ? 'Enter a valid date as DD/MM/YYYY.'
    : min && ymd < min ? (minMessage ?? `Date must be on or after ${toDmy(min)}.`)
    : max && ymd > max ? (maxMessage ?? `Date must be on or before ${toDmy(max)}.`)
    : '';

  useEffect(() => { inputRef.current?.setCustomValidity(error); }, [error]);

  const commit = (t: string) => {
    setText(t);
    const v = parseDmy(t);
    onChange?.(v ?? '');
  };

  // Desktop Chrome opens its calendar only from the indicator, so open it explicitly; phones open it on tap.
  const openPicker = (e: React.MouseEvent<HTMLInputElement>) => {
    try { e.currentTarget.showPicker(); } catch { /* not supported or already open */ }
  };

  return (
    <div className="date-wrap">
      <div className="date-box">
      <input
        ref={inputRef} id={id} type="text" inputMode="numeric" autoComplete="off" placeholder="DD/MM/YYYY" maxLength={10}
        className={`wp-input ${touched && error ? 'invalid' : ''} ${className ?? ''}`.trim()}
        value={text} required={required} disabled={disabled} aria-invalid={touched && !!error} aria-describedby={touched && error ? `${id}-err` : undefined}
        onChange={(e) => commit(mask(e.target.value))}
        onBlur={() => setTouched(true)}
        onInvalid={() => setTouched(true)}
      />
      <span className="date-btn" aria-hidden="true">
        <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <rect x="3" y="5" width="18" height="16" rx="2" /><path d="M3 10h18M8 3v4M16 3v4" />
        </svg>
      </span>
      {/* Invisible native date input laid over the icon: tapping it opens the phone's own picker (iOS/Android). */}
      <input type="date" className="date-picker" min={min} max={max} value={ymd ?? ''} disabled={disabled} tabIndex={-1}
        aria-label="Open calendar" title="Open calendar" onClick={openPicker}
        onChange={(e) => {
          // Mobile pickers (e.g. iOS Safari) ignore min/max: pull an out-of-range pick back into range.
          let v = e.target.value;
          if (!v) return;
          if (max && v > max) v = max;
          if (min && v < min) v = min;
          commit(toDmy(v)); setTouched(true);
        }} />
      </div>
      {name && <input type="hidden" name={name} value={ymd ?? ''} />}
      {touched && error && <span id={`${id}-err`} className="wp-error small">{error}</span>}
    </div>
  );
}
