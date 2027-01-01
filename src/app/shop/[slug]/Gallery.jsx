import { useRef, useState } from 'react';
import { Picture } from './parts';

/** All pictures of a product, to swipe through. */
export default function Gallery({ product }) {
  const track = useRef(null);
  const [at, setAt] = useState(0);
  const [furthest, setFurthest] = useState(0);
  const { name, pictures = [] } = product;
  if (pictures.length < 2) return <Picture product={product} />;

  const onScroll = ({ currentTarget: { scrollLeft, clientWidth } }) => {
    const next = Math.round(scrollLeft / clientWidth);
    setAt(next);
    setFurthest((f) => Math.max(f, next));
  };
  return (
    <div className="sh-gallery">
      <div className="sh-slides" ref={track} role="group" aria-label={`${pictures.length} pictures of ${name}`} tabIndex={0} onScroll={onScroll}>
        {/* Only the next one is loaded ahead: customers pay for their mobile data */}
        {pictures.map((url, i) => <Picture key={url} alt={`${name}, picture ${i + 1} of ${pictures.length}`} product={{ name, image_url: i <= furthest + 1 ? url : null }} />)}
      </div>
      <div className="sh-dots">
        {pictures.map((url, i) => (
          <button key={url} type="button" aria-label={`Picture ${i + 1}`} aria-pressed={i === at} onClick={() => track.current.scrollTo({ left: i * track.current.clientWidth })} />
        ))}
      </div>
    </div>
  );
}
