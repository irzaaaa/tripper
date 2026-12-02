import { useEffect, useRef, useState } from 'react';
import { Compass, Send } from 'lucide-react';
import { api } from './utils.js';
import { mapSearch } from './PlacesMap.jsx';

const greeting = { role: 'assistant', content: 'Where would you like to go next? Tell me what you enjoy on a trip and where you are travelling from. I can suggest countries and specific places that fit.' };
const starters = ['A week of beaches and street food', 'Mountains and easy hikes for a family', 'A short city break with museums'];

export default function TravelAssistant() {
  const [messages, setMessages] = useState([greeting]);
  const [input, setInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const log = useRef(null);
  const request = useRef(null);

  useEffect(() => {
    log.current.scrollTop = log.current.scrollHeight;
  }, [messages, busy]);
  useEffect(() => () => request.current?.abort(), []);

  async function send(text) {
    const content = text.trim();
    if (!content || request.current) return;
    const controller = new AbortController();
    request.current = controller;
    const next = [...messages, { role: 'user', content }];
    setMessages(next);
    setInput('');
    setBusy(true);
    setError('');
    try {
      const response = await api('/features/assistant/chat', {
        method: 'POST', body: { messages: next.slice(1) }, signal: controller.signal,
      });
      setMessages([...next, { role: 'assistant', content: response.reply, mode: response.mode, mapQuery: response.mapQuery }]);
    } catch (err) {
      if (!controller.signal.aborted) {
        setMessages(messages);
        setInput(content);
        setError(err.message);
      }
    } finally {
      request.current = null;
      if (!controller.signal.aborted) setBusy(false);
    }
  }

  return <section className="surface travel-chat mb-4" aria-labelledby="travel-chat-title">
    <header className="travel-chat-header">
      <Compass aria-hidden="true" size={28} />
      <div><h2 id="travel-chat-title">Tripper travel assistant</h2>
        <p>Talk through your plans and discover places to visit.</p></div>
      <button type="button" className="btn btn-outline-light btn-sm ms-auto" disabled={busy || messages.length === 1}
        onClick={() => { setMessages([greeting]); setInput(''); setError(''); }}>New chat</button>
    </header>
    <div className="travel-chat-log" ref={log} role="log" aria-label="Travel conversation">
      {messages.map((message, index) => <article className={'travel-bubble ' + message.role} key={index}>
        <strong>{message.role === 'user' ? 'You' : message.mode === 'ai' ? 'Tripper · Cloudflare Workers AI' : 'Tripper'}</strong>
        <p>{message.content}</p>
        {message.mapQuery && <a href={mapSearch(message.mapQuery)} target="_blank" rel="noreferrer">Find these places in Google Maps</a>}
      </article>)}
      {busy && <p role="status" className="text-secondary">Tripper is preparing a reply...</p>}
    </div>
    <div className="travel-chat-compose">
      {messages.length === 1 && <div className="d-flex flex-wrap gap-2 mb-3">
        {starters.map(text => <button className="btn btn-sm btn-outline-primary" key={text} onClick={() => send(text)}>{text}</button>)}
      </div>}
      {error && <p className="text-danger" role="alert">{error}</p>}
      <form className="d-flex gap-2" onSubmit={event => { event.preventDefault(); send(input); }}>
        <input className="form-control" aria-label="Message travel assistant" placeholder="Ask about countries or places to visit"
          value={input} onChange={event => setInput(event.target.value)} maxLength={1200} disabled={busy} />
        <button className="btn btn-primary d-flex align-items-center gap-2" disabled={busy || !input.trim()}>
          <Send size={16} aria-hidden="true" /> Send
        </button>
      </form>
    </div>
  </section>;
}
