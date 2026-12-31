import { useAuth } from '@/contexts/AuthContext';

/** The owner is probably still signed in, but the server could not be asked. */
export default function Offline() {
  const { retry } = useAuth();
  return (
    <div className="bz-loading-page" role="alert" style={{ flexDirection: 'column', padding: 20, textAlign: 'center' }}>
      <span>Sellumi.ai could not be reached. Check your internet connection.</span>
      <button type="button" className="bz-btn bz-btn--primary" onClick={retry}>Try again</button>
    </div>
  );
}
