import { useEffect, useState } from 'react';

interface NumberInputProps {
  value: number;
  onChange: (next: number) => void;
  min?: number;
  max?: number;
  integer?: boolean;
  className?: string;
  ariaLabel?: string;
  placeholder?: string;
}

/**
 * Buffered numeric input: lets beginners backspace empty or type decimals smoothly
 * without mid-keystroke clamping, then clamps and commits clean numbers on blur or Enter.
 */
export function NumberInput({
  value,
  onChange,
  min = 0,
  max,
  integer = false,
  className,
  ariaLabel,
  placeholder,
}: NumberInputProps) {
  const [text, setText] = useState(String(value));
  const [focused, setFocused] = useState(false);

  useEffect(() => {
    if (!focused) setText(String(value));
  }, [value, focused]);

  const clamp = (n: number) => {
    let out = integer ? Math.round(n) : n;
    if (out < min) out = min;
    if (max !== undefined && out > max) out = max;
    return out;
  };

  const commit = (raw: string) => {
    const trimmed = raw.trim();
    if (!trimmed || trimmed === '-' || trimmed === '.') {
      const reset = clamp(min);
      setText(String(reset));
      if (reset !== value) onChange(reset);
      return;
    }
    const parsed = Number(trimmed);
    if (!Number.isFinite(parsed)) {
      setText(String(value));
      return;
    }
    const clean = clamp(parsed);
    setText(String(clean));
    if (clean !== value) onChange(clean);
  };

  return (
    <input
      type="text"
      inputMode="decimal"
      className={className}
      aria-label={ariaLabel}
      placeholder={placeholder}
      value={text}
      onFocus={() => setFocused(true)}
      onChange={(e) => {
        const next = e.target.value;
        setText(next);
        if (next.trim() !== '' && !next.endsWith('.')) {
          const parsed = Number(next);
          if (Number.isFinite(parsed) && parsed >= min && (max === undefined || parsed <= max)) {
            onChange(integer ? Math.round(parsed) : parsed);
          }
        }
      }}
      onBlur={() => {
        setFocused(false);
        commit(text);
      }}
      onKeyDown={(e) => {
        if (e.key === 'Enter') commit(text);
      }}
    />
  );
}
