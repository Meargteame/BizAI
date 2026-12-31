import { useEffect, useRef, useState } from 'react';
import { PackageIcon } from '@/components/icons/Icons';
import smallJpeg from '@/lib/smallJpeg';

// Closing the file chooser fires "cancel", which would reach the dialog and close the whole form.
const stop = (e) => e.stopPropagation();
const keepFormOpen = (input) => input?.addEventListener('cancel', stop);

/** The small picture of a product, or a quiet placeholder. Give it key={url}, so a new picture is tried again. */
export function Thumb({ url, large }) {
  const [broken, setBroken] = useState(false);
  const className = `bz-thumb${large ? ' bz-thumb--large' : ''}`;
  if (!url || broken) return <span className={className} aria-hidden="true"><PackageIcon size={large ? 28 : 18} /></span>;
  return <img className={className} src={url} alt="" loading="lazy" onError={() => setBroken(true)} />;
}

/**
 * The picture field of the product form. `picture` is undefined while nothing was
 * changed, null to remove `current`, or { blob, url } for a new one.
 */
export default function ProductPicture({ current, picture, onChange, onBusy }) {
  const input = useRef(null);
  const [reading, setReading] = useState(false);
  const [error, setError] = useState('');
  const shown = picture === undefined ? current : picture?.url;

  useEffect(() => () => { if (picture) URL.revokeObjectURL(picture.url); }, [picture]);

  const busy = (value) => { setReading(value); onBusy(value); };

  const choose = async (e) => {
    const file = e.target.files[0];
    e.target.value = ''; // so the same file can be chosen again
    if (!file) return;
    setError('');
    busy(true);
    try {
      const blob = await smallJpeg(file);
      onChange({ blob, url: URL.createObjectURL(blob) });
    } catch (err) {
      setError(err.message);
    }
    busy(false);
  };

  return (
    <div className="bz-form-group">
      <span className="bz-label">Picture</span>
      <div className="bz-row">
        <Thumb key={shown} url={shown} large />
        <button type="button" className="bz-btn bz-btn--secondary bz-btn--sm" disabled={reading} onClick={() => input.current.click()}>
          {reading ? 'Reading…' : shown ? 'Replace' : 'Choose picture'}
        </button>
        {shown && <button type="button" className="bz-btn bz-btn--ghost bz-btn--sm" disabled={reading} onClick={() => onChange(current ? null : undefined)}>Remove</button>}
      </div>
      <input ref={(el) => { input.current = el; keepFormOpen(el); }} type="file" accept="image/*" hidden onChange={choose} />
      {error && <div className="bz-error-box" role="alert">{error}</div>}
    </div>
  );
}
