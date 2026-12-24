import React, { useRef } from 'react';

interface RupiahInputProps
  extends Omit<
    React.InputHTMLAttributes<HTMLInputElement>,
    'type' | 'value' | 'onChange' | 'inputMode'
  > {
  value: number | '' | null | undefined;
  onValueChange: (value: number | '') => void;
  zeroAsEmpty?: boolean;
  maxAmount?: number;
}

export const formatRupiahDigits = (
  value: number | '' | null | undefined,
  zeroAsEmpty = false
): string => {
  if (value === '' || value === null || value === undefined) return '';
  const num = Number(value);
  if (!Number.isFinite(num)) return '';
  const normalized = Math.max(0, Math.round(num));
  if (zeroAsEmpty && normalized === 0) return '';
  return normalized.toLocaleString('id-ID');
};

export const RupiahInput: React.FC<RupiahInputProps> = ({
  value,
  onValueChange,
  zeroAsEmpty = false,
  maxAmount,
  ...rest
}) => {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const displayValue = formatRupiahDigits(value, zeroAsEmpty);

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const raw = e.target.value;
    const caretPos = e.target.selectionStart ?? raw.length;
    const digitsBeforeCaret = raw.slice(0, caretPos).replace(/\D/g, '').length;

    const digitsOnly = raw.replace(/\D/g, '');
    if (!digitsOnly) {
      onValueChange('');
      return;
    }

    let nextNum = Number(digitsOnly);
    if (!Number.isFinite(nextNum)) {
      onValueChange('');
      return;
    }
    if (typeof maxAmount === 'number' && Number.isFinite(maxAmount)) {
      nextNum = Math.min(Math.max(0, Math.round(maxAmount)), nextNum);
    }

    onValueChange(nextNum);

    const nextFormatted = nextNum.toLocaleString('id-ID');
    requestAnimationFrame(() => {
      const el = inputRef.current;
      if (!el || document.activeElement !== el) return;
      if (digitsBeforeCaret === 0) {
        el.setSelectionRange(0, 0);
        return;
      }
      let seen = 0;
      let targetPos = nextFormatted.length;
      for (let i = 0; i < nextFormatted.length; i++) {
        if (/\d/.test(nextFormatted[i])) {
          seen++;
          if (seen === digitsBeforeCaret) {
            targetPos = i + 1;
            break;
          }
        }
      }
      el.setSelectionRange(targetPos, targetPos);
    });
  };

  return (
    <input
      ref={inputRef}
      type="text"
      inputMode="numeric"
      value={displayValue}
      onChange={handleChange}
      {...rest}
    />
  );
};
