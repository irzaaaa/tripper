import { createContext, useContext, useEffect, useId, useRef, useState } from 'react';
import { Volume2, VolumeX } from 'lucide-react';

const NoticeContext = createContext(null);
export const useNotice = () => useContext(NoticeContext);

export function NoticeProvider({ children }) {
  const [notice, setNotice] = useState(null);
  const [muted, setMuted] = useState(() => {
    try { return localStorage.getItem('tripcraft-chime-muted') === 'true'; } catch { return false; }
  });
  const dialog = useRef(null);
  const audio = useRef(null);
  const title = useId();

  function armSound() {
    if (muted) return;
    try {
      const Audio = window.AudioContext || window.webkitAudioContext;
      if (!Audio) return;
      audio.current ??= new Audio();
      return audio.current.state === 'running' ? Promise.resolve() : audio.current.resume().catch(() => {});
    } catch {}
  }

  async function showNotice(next) {
    setNotice(next);
    await armSound();
    if (muted || audio.current?.state !== 'running') return;
    try {
      const context = audio.current;
      [523.25, 659.25].forEach((frequency, index) => {
        const start = context.currentTime + index * 0.12;
        const tone = context.createOscillator();
        const volume = context.createGain();
        tone.frequency.value = frequency;
        volume.gain.setValueAtTime(0, start);
        volume.gain.linearRampToValueAtTime(0.08, start + 0.02);
        volume.gain.exponentialRampToValueAtTime(0.001, start + 0.2);
        tone.connect(volume).connect(context.destination);
        tone.start(start);
        tone.stop(start + 0.21);
      });
    } catch {}
  }

  useEffect(() => {
    if (notice && !dialog.current.open) dialog.current.showModal();
  }, [notice]);

  function toggleSound() {
    setMuted(!muted);
    try { localStorage.setItem('tripcraft-chime-muted', String(!muted)); } catch {}
  }

  return <NoticeContext.Provider value={{ armSound, showNotice }}>
    {children}
    <dialog ref={dialog} className="action-notice surface" aria-labelledby={title} onClose={() => setNotice(null)}>
      {notice && <>
        <h2 id={title}>{notice.title}</h2>
        <p>{notice.message}</p>
        <div className="d-flex flex-wrap align-items-center gap-2">
          <button type="button" className="btn btn-outline-primary btn-sm me-auto" onClick={toggleSound}>
            {muted ? <VolumeX size={16} aria-hidden="true" /> : <Volume2 size={16} aria-hidden="true" />}
            {' '}{muted ? 'Enable sound' : 'Mute sound'}
          </button>
          <button className={notice.href ? 'btn btn-outline-primary' : 'btn btn-primary'} onClick={() => dialog.current.close()}>
            {notice.href ? 'Cancel' : 'Done'}
          </button>
          {notice.href && <a className="btn btn-primary" href={notice.href} target="_blank" rel="noopener noreferrer"
            onClick={() => dialog.current.close()}>Continue in new tab</a>}
        </div>
      </>}
    </dialog>
  </NoticeContext.Provider>;
}
