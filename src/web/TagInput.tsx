import { useState } from 'react';
import type { Niche } from '../shared/types.ts';
import { nicheTags } from '../shared/niche-registry.ts';
import { useI18n } from './i18n.tsx';

const normalize = (tag: string) => tag.trim().toLowerCase().replace(/^#/, '').replace(/\s+/g, '-');

export function TagInput({
  value,
  niche,
  onChange,
}: {
  value: string[];
  niche: Niche | null;
  onChange: (tags: string[]) => void;
}) {
  const { bi } = useI18n();
  const [text, setText] = useState('');

  const add = (raw: string) => {
    const tags = raw.split(',').map(normalize).filter(Boolean);
    const next = [...new Set([...value, ...tags])];
    if (next.length !== value.length) onChange(next);
    setText('');
  };

  const suggestions = nicheTags(niche).filter((t) => !value.includes(t));

  return (
    <div className="tag-input">
      <div className="chips editable">
        {value.map((tag) => (
          <span key={tag} className="chip">
            #{tag}
            <button type="button" aria-label={bi(`Remove ${tag}`, `إزالة ${tag}`)} onClick={() => onChange(value.filter((t) => t !== tag))}>
              ×
            </button>
          </span>
        ))}
        <input
          value={text}
          placeholder={value.length ? bi('Add tag', 'إضافة وسم') : bi('Type a tag and press Enter', 'اكتب وسمًا ثم اضغط Enter')}
          aria-label={bi('Add tag', 'إضافة وسم')}
          onChange={(e) => {
            if (e.target.value.endsWith(',')) add(e.target.value);
            else setText(e.target.value);
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              add(text);
            } else if (e.key === 'Backspace' && !text && value.length) {
              onChange(value.slice(0, -1));
            }
          }}
          onBlur={() => text && add(text)}
        />
      </div>
      {suggestions.length > 0 && (
        <div className="suggestions">
          <span className="muted">{bi('Suggested:', 'مقترح:')}</span>
          {suggestions.map((t) => (
            <button type="button" key={t} className="chip suggestion" onClick={() => add(t)}>
              +{t}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
