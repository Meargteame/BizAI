import { useEffect, useId, useRef, useState } from 'react';
import { CheckIcon, ChevronDownIcon } from './icons/Icons';

/**
 * A text field with a list to pick from. Anything else can be typed too.
 * `options` are texts, or { value, label } when the list should say more.
 */
export default function ComboField({ label, hint, options, value, onChange, ...input }) {
  const id = useId();
  const box = useRef(null);
  const list = useRef(null);
  const [open, setOpen] = useState(false);
  const [typed, setTyped] = useState(false); // since the list opened; before that it shows everything
  const [active, setActive] = useState(-1);

  const word = String(value).trim().toLowerCase();
  const all = options.map((o) => (typeof o === 'string' ? { value: o, label: o } : o));
  const shown = typed && word ? all.filter((o) => o.label.toLowerCase().includes(word) || o.value.toLowerCase().includes(word)) : all;
  const visible = open && shown.length > 0;

  useEffect(() => {
    if (visible) list.current?.children[active]?.scrollIntoView({ block: 'nearest' });
  }, [visible, active]);

  const show = () => { setTyped(false); setActive(-1); setOpen(true); };
  const pick = (option) => { onChange(option.value); setOpen(false); };
  const onKeyDown = (e) => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault(); // also keeps a number field from counting up
      if (!visible) { show(); return; }
      const step = e.key === 'ArrowDown' ? 1 : -1;
      setActive((a) => (a === -1 && step === -1 ? shown.length - 1 : (a + step + shown.length) % shown.length));
    } else if (e.key === 'Enter' && visible && active >= 0) {
      e.preventDefault(); // choose, do not send the form
      pick(shown[active]);
    } else if (e.key === 'Escape' && visible) {
      setOpen(false);
    }
  };

  return (
    <div className="au-field au-combo">
      <label htmlFor={id}>{label}</label>
      <div className="au-input">
        <input
          ref={box} id={id} type="text" role="combobox" autoComplete="off"
          aria-expanded={visible} aria-controls={`${id}-list`} aria-autocomplete="list"
          aria-activedescendant={visible && active >= 0 ? `${id}-${active}` : undefined}
          aria-describedby={hint ? `${id}-hint` : undefined}
          value={value}
          onChange={(e) => { onChange(e.target.value); setTyped(true); setActive(-1); setOpen(true); }}
          onClick={() => { if (!visible) show(); }}
          onKeyDown={onKeyDown}
          onBlur={() => setOpen(false)}
          {...input}
        />
        {/* The keyboard opens the list with the arrow keys. Keeping the focus in the field keeps the list open. */}
        <button type="button" tabIndex={-1} aria-label={`Show choices for ${label}`} onMouseDown={(e) => e.preventDefault()} onClick={() => { box.current.focus(); if (visible) setOpen(false); else show(); }}>
          <ChevronDownIcon size={18} />
        </button>
        {visible && (
          <ul ref={list} id={`${id}-list`} role="listbox" aria-label={label} onMouseDown={(e) => e.preventDefault()}>
            {shown.map((o, i) => (
              <li key={o.label} id={`${id}-${i}`} role="option" aria-selected={o.value === String(value)} className={i === active ? 'active' : ''} onMouseEnter={() => setActive(i)} onClick={() => pick(o)}>
                {o.label}{o.value !== '' && o.value === String(value) && <CheckIcon size={16} />}
              </li>
            ))}
          </ul>
        )}
      </div>
      {hint && <small id={`${id}-hint`}>{hint}</small>}
    </div>
  );
}
