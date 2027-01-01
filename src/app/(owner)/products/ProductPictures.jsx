import { useEffect, useRef, useState } from 'react';
import { PackageIcon, PlusIcon, XIcon } from '@/components/icons/Icons';
import { MAX_PICTURES } from '@/lib/pictures';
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
 * The pictures in the product form, the first one first. Each is { url }, and
 * { url, blob } while it is not uploaded. `onChange` gets a function that makes
 * the new list out of the old one. Nothing is saved here.
 */
export default function ProductPictures({ pictures, onChange, onBusy }) {
  const input = useRef(null);
  const made = useRef([]);
  const [reading, setReading] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    const urls = made.current;
    return () => urls.forEach((url) => URL.revokeObjectURL(url));
  }, []);

  const choose = async (e) => {
    const files = [...e.target.files];
    e.target.value = ''; // so the same file can be chosen again
    if (!files.length) return;
    const room = MAX_PICTURES - pictures.length;
    setError(files.length > room ? `A product can have ${MAX_PICTURES} pictures. The others were left out.` : '');
    setReading(true);
    onBusy(true);
    for (const file of files.slice(0, room)) {
      try {
        const blob = await smallJpeg(file);
        const url = URL.createObjectURL(blob);
        made.current.push(url);
        onChange((list) => [...list, { url, blob }]);
      } catch (err) {
        setError(err.message);
      }
    }
    setReading(false);
    onBusy(false);
  };

  return (
    <div className="bz-form-group">
      <span className="bz-label">Pictures</span>
      <div className="bz-pictures">
        {pictures.map(({ url }, i) => (
          <div className="bz-picture" key={url}>
            <button type="button" className="bz-picture-show" disabled={i === 0} aria-label={i ? `Put picture ${i + 1} first` : 'First picture'} onClick={() => onChange((list) => [list[i], ...list.filter((_, at) => at !== i)])}>
              <Thumb url={url} large />
            </button>
            <button type="button" className="bz-picture-remove" aria-label={`Remove picture ${i + 1}`} onClick={() => onChange((list) => list.filter((_, at) => at !== i))}><XIcon size={14} /></button>
          </div>
        ))}
        {pictures.length < MAX_PICTURES && (
          <button type="button" className="bz-picture-add" aria-label="Add pictures" disabled={reading} onClick={() => input.current.click()}>
            {reading ? <span className="bz-spinner" /> : <PlusIcon size={18} />}
          </button>
        )}
      </div>
      {pictures.length > 1 && <p className="bz-text-sm bz-text-secondary">Customers see the first one first. Tap another to put it there.</p>}
      <input ref={(el) => { input.current = el; keepFormOpen(el); }} type="file" accept="image/*" multiple hidden onChange={choose} />
      {error && <div className="bz-error-box" role="alert">{error}</div>}
    </div>
  );
}
