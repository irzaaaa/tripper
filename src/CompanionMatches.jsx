import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { Bell } from 'lucide-react'
import { countryName } from './CountrySelect.jsx'
import { api, money } from './utils.js'

export function CompanionSafety({ identity, onChange }) {
  const [action, setAction] = useState('')
  const [reason, setReason] = useState('')
  const [busy, setBusy] = useState(false)
  const [status, setStatus] = useState('')
  const [error, setError] = useState('')

  async function submit(event) {
    event.preventDefault()
    setBusy(true)
    setError('')
    try {
      await api('/companions/safety', { method: 'POST', body: { ...identity, action, reason } })
      setStatus(action === 'block' ? 'Traveller blocked.' : 'Report sent to Tripper administrators.')
      setAction('')
      setReason('')
      onChange?.()
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }

  return <div className="mt-2">
    {!action && <div className="d-flex flex-wrap gap-2">
      <button type="button" className="btn btn-sm btn-outline-primary" onClick={() => setAction('report')}>Report</button>
      <button type="button" className="btn btn-sm btn-outline-danger" onClick={() => setAction('block')}>Block</button>
    </div>}
    {action && <div className="mt-2">
      {action === 'report' ? <label className="form-label w-100">What happened?
        <textarea className="form-control" value={reason} onChange={e => setReason(e.target.value)} minLength={5} maxLength={1000} rows={3} />
      </label> : <p>Block this traveller from future matching and messages?</p>}
      <button type="button" className="btn btn-sm btn-primary me-2" onClick={submit}
        disabled={busy || (action === 'report' && reason.trim().length < 5)}>{action === 'report' ? 'Send report' : 'Block traveller'}</button>
      <button type="button" className="btn btn-sm btn-outline-primary" disabled={busy} onClick={() => { setAction(''); setError('') }}>Cancel</button>
    </div>}
    {status && <p role="status" className="text-success mb-0">{status}</p>}
    {error && <p role="alert" className="text-danger mb-0">{error}</p>}
  </div>
}

export function CompanionListingCard({ match, plan, refresh }) {
  const [sending, setSending] = useState(false)
  const [status, setStatus] = useState(match.requestStatus)
  const [error, setError] = useState('')
  const compatibility = match.compatibility
  const { score, days, budgetSimilarity, interests, sameCity } = compatibility || {}
  const target = { id: match.id, source: match.source }
  const listingPlan = { destinationCountryCode: match.countryCode, destinationCity: match.destinationCity,
    startDate: match.startDate, endDate: match.endDate, budget: match.budget, travelers: match.travelers,
    preferences: match.preferences }
  const coolingDown = match.retryAt && new Date(match.retryAt).getTime() > Date.now()

  async function send() {
    setSending(true)
    setError('')
    try {
      const result = await api('/companions/requests', { method: 'POST', body: plan ? { plan, target } : { join: true, target } })
      setStatus(result.status)
    } catch (err) {
      setError(err.message)
    } finally {
      setSending(false)
    }
  }

  return <article className="companion-card h-100">
    <div className="d-flex justify-content-between align-items-start gap-2">
      <div><h3 className="h5 mb-1">{match.name}</h3><p className="mb-1">{[match.destinationCity, countryName(match.countryCode)].filter(Boolean).join(', ')}</p></div>
      {compatibility && <span className="match-score">{score}% match</span>}
    </div>
    <p className="mb-1">{match.startDate} to {match.endDate}</p>
    <p className="mb-1">{money(match.budget)} estimated &middot; {match.travelers} {match.travelers === 1 ? 'traveller' : 'travellers'}</p>
    <p className="small"><strong>{compatibility ? 'Common interests' : 'Interests'}</strong>{' '}
      {(compatibility ? interests : match.preferences)?.join(', ') || 'None listed'}</p>
    {compatibility && <details className="mb-3">
      <summary>Why this match?</summary>
      <ul className="small mb-0">
        <li>{days ? days + ' overlapping ' + (days === 1 ? 'day' : 'days') : 'Travel dates do not overlap'} &middot; up to 45 points</li>
        <li>{budgetSimilarity}% budget similarity per person &middot; up to 25 points</li>
        <li>{interests.length ? 'Shared interests: ' + interests.join(', ') : 'No shared interests recorded'} &middot; up to 20 points</li>
        <li>{sameCity ? 'Same destination city' : 'Different or unspecified destination city'} &middot; up to 10 points</li>
      </ul>
    </details>}
    {status ? <Link to="/account#companion-requests">{status === 'pending' ? 'Request pending' : 'Plan together'}</Link> :
      <button type="button" className="btn btn-primary btn-sm" onClick={send} disabled={sending || coolingDown}>
        {sending ? 'Sending...' : plan ? 'Send companion request' : 'Request to join'}
      </button>}
    {!status && coolingDown && <p className="small mt-2 mb-0">
      Request declined. Try again after {new Date(match.retryAt).toLocaleString()}.
    </p>}
    {error && <p role="alert" className="text-danger">{error}</p>}
    <CompanionSafety identity={{ plan: plan || listingPlan, target }} onChange={refresh} />
  </article>
}

export function CompanionMatches({ result, refresh }) {
  if (!result) return null
  return <section className="surface feature-panel mb-3" aria-labelledby="matching-travellers-title">
    <h2 className="h4" id="matching-travellers-title">Matching travellers</h2>
    {result.matches.length === 0 ? <p className="mb-0" role="status">
      No matching travellers found yet. Publish your travel listing so other travellers planning a similar trip can discover you.
    </p> : <div className="feature-grid mt-3">{result.matches.map(match => <CompanionListingCard
      key={match.source + ':' + match.id + ':' + match.requestStatus} match={match} plan={result.plan} refresh={refresh} />)}</div>}
  </section>
}

export function CompanionNotifications({ user }) {
  const [unread, setUnread] = useState(0)
  useEffect(() => {
    const controller = new AbortController()
    if (!user?._id) { setUnread(0); return () => controller.abort() }
    function refresh() {
      api('/companions/notifications', { signal: controller.signal })
        .then(result => { if (!controller.signal.aborted) setUnread(result.unread) })
        .catch(() => {})
    }
    refresh()
    const timer = setInterval(refresh, 12000)
    window.addEventListener('focus', refresh)
    window.addEventListener('companion-requests-changed', refresh)
    return () => {
      controller.abort()
      clearInterval(timer)
      window.removeEventListener('focus', refresh)
      window.removeEventListener('companion-requests-changed', refresh)
    }
  }, [user?._id])

  if (!user?._id) return null
  return <Link className="btn btn-outline-primary btn-sm d-inline-flex align-items-center gap-1" to="/account#companion-requests"
    aria-label={unread ? `Companion requests, ${unread} unread` : 'Companion requests'}>
    <Bell size={17} aria-hidden="true" />
    {unread > 0 && <span className="support-unread" role="status">{unread}</span>}
  </Link>
}

function Conversation({ row }) {
  const [messages, setMessages] = useState([])
  const [hasMore, setHasMore] = useState(false)
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const path = '/companions/requests/' + row.id + '/messages'

  useEffect(() => {
    const request = new AbortController()
    async function sync() {
      try {
        const data = await api(path, { signal: request.signal })
        if (request.signal.aborted) return
        setMessages(current => {
          const merged = new Map([...current, ...data.messages].map(message => [message.id, message]))
          return [...merged.values()].sort((a, b) => a.id.localeCompare(b.id))
        })
        setHasMore(current => data.hasMore && current !== 'finished' ? true : current)
      } catch (err) {
        if (!request.signal.aborted) setError(err.message)
      }
    }
    sync()
    const timer = setInterval(sync, 7000)
    return () => { clearInterval(timer); request.abort() }
  }, [path])

  async function older() {
    try {
      const data = await api(path + '?before=' + messages[0].id)
      setMessages(current => {
        const merged = new Map([...data.messages, ...current].map(message => [message.id, message]))
        return [...merged.values()].sort((a, b) => a.id.localeCompare(b.id))
      })
      setHasMore(data.hasMore || 'finished')
    } catch (err) {
      setError(err.message)
    }
  }

  async function send(event) {
    event.preventDefault()
    setError('')
    setBusy(true)
    try {
      const message = await api(path, { method: 'POST', body: { text } })
      setMessages(current => current.some(item => item.id === message.id) ? current : [...current, message])
      setText('')
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }

  return <div className="mt-3">
    {hasMore === true && <button className="btn btn-link btn-sm" onClick={older}>Load earlier messages</button>}
    <ul className="private-messages list-unstyled" role="log" aria-label="Private messages">
      {!messages.length && <li className="text-secondary">No messages yet.</li>}
      {messages.map(message => <li key={message.id} className={message.mine ? 'mine' : ''}>
        <strong>{message.mine ? 'You' : row.other?.name}</strong>
        <p className="mb-0 feedback-message">{message.text}</p>
        <small>{new Date(message.sentAt).toLocaleString()}</small>
      </li>)}
    </ul>
    {row.status === 'accepted' && !row.blocked && <form onSubmit={send}>
      <div className="d-flex flex-wrap gap-2 mb-2">
        {row.senderPlan?.destinationCity && <Link className="btn btn-outline-primary btn-sm"
          to={'/planner?' + new URLSearchParams({ place: row.senderPlan.destinationCity + ', ' + countryName(row.countryCode) })}>
          Open destination in Trip Planner
        </Link>}
        <button type="button" className="btn btn-outline-primary btn-sm" disabled={Boolean(text.trim())}
          onClick={() => setText("Let's agree on our trip plans:\nMeeting place and time: \nAccommodation: \nActivities: \nHow to split costs: ")}>
          Start a planning message
        </button>
      </div>
      <label className="form-label" htmlFor={'companion-message-' + row.id}>Private message</label>
      <textarea id={'companion-message-' + row.id} className="form-control" rows={2} value={text} maxLength={1500}
        onChange={e => setText(e.target.value)} />
      <button className="btn btn-primary btn-sm mt-2" disabled={busy || !text.trim()}>Send message</button>
    </form>}
    {error && <p className="text-danger" role="alert">{error}</p>}
  </div>
}

function RequestCard({ row, refresh }) {
  const [open, setOpen] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  async function action(value) {
    setBusy(true)
    setError('')
    try {
      await api('/companions/requests/' + row.id, { method: 'PATCH', body: { action: value } })
      if (value === 'accept') setOpen(true)
      await refresh()
      window.dispatchEvent(new Event('companion-requests-changed'))
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }

  async function markSeen() {
    if (!row.notification) return
    try {
      await api('/companions/requests/' + row.id + '/seen', { method: 'POST', body: { status: row.status } })
      await refresh()
      window.dispatchEvent(new Event('companion-requests-changed'))
    } catch (err) {
      setError(err.message)
    }
  }

  const actions = row.status === 'pending' ? row.incoming && !row.blocked ? ['accept', 'reject'] : row.incoming ? ['reject'] : ['cancel'] : []
  return <article className="companion-card">
    <h3 className="h5 mb-1">{row.other?.name || 'Tripper traveller'}</h3>
    <p className="mb-2">{row.incoming ? 'Incoming' : 'Outgoing'} · {countryName(row.countryCode)} · {row.status}{row.blocked ? ' · Blocked' : ''}</p>
    {row.senderPlan && <p className="small mb-2">{row.senderPlan.destinationCity} &middot; {row.senderPlan.startDate} to {row.senderPlan.endDate}</p>}
    {row.notification && <div className="alert alert-info py-2">
      <p className="small mb-1">{row.notification === 'incoming'
        ? (row.kind === 'join' ? 'This traveller requested to join your published trip.' : 'This traveller sent you a companion request.')
        : row.notification === 'accepted' ? 'Your request was accepted. You can start planning together.' : 'Your request was declined.'}</p>
      <button type="button" className="btn btn-link btn-sm p-0" onClick={markSeen}>Mark as read</button>
    </div>}
    {row.retryAt && <p className="small text-secondary">You can try again after {new Date(row.retryAt).toLocaleString()}.</p>}
    <div className="d-flex flex-wrap gap-2">
      {actions.map(value => <button type="button" className="btn btn-sm btn-outline-primary text-capitalize" key={value}
        disabled={busy} onClick={() => action(value)}>{value}</button>)}
      {row.status === 'accepted' && <>
        <button className="btn btn-primary btn-sm" aria-expanded={open} onClick={() => { setOpen(!open); if (!open) markSeen() }}>{open ? 'Close messages' : 'Plan together'}</button>
        <button className="btn btn-outline-danger btn-sm" disabled={busy} onClick={() => action('cancel')}>End conversation</button>
      </>}
      {row.status === 'cancelled' && row.hadConversation && <button className="btn btn-outline-primary btn-sm" onClick={() => setOpen(!open)}>
        {open ? 'Close messages' : 'View archived messages'}
      </button>}
    </div>
    {error && <p className="text-danger" role="alert">{error}</p>}
    {open && ['accepted', 'cancelled'].includes(row.status) && <Conversation row={row} />}
    {!row.blocked && <CompanionSafety identity={{ requestId: row.id }} onChange={refresh} />}
  </article>
}

export default function CompanionRequests() {
  const [requests, setRequests] = useState(null)
  const [error, setError] = useState('')

  async function refresh(signal) {
    const { requests: rows } = await api('/companions/requests', { signal })
    if (!signal?.aborted) { setRequests(rows); setError('') }
  }

  useEffect(() => {
    const controller = new AbortController()
    const load = () => refresh(controller.signal).catch(err => { if (!controller.signal.aborted) setError(err.message) })
    load()
    const timer = setInterval(load, 12000)
    return () => { clearInterval(timer); controller.abort() }
  }, [])

  return <section id="companion-requests" className="surface feature-panel mt-4">
    <h2>Companion requests</h2>
    <p>Manage incoming and outgoing requests and open private conversations.</p>
    <button className="btn btn-outline-primary btn-sm mb-3" onClick={() => refresh().catch(err => setError(err.message))}>Refresh requests</button>
    {error && <p className="text-danger" role="alert">{error}</p>}
    {!requests && !error && <p role="status">Loading requests…</p>}
    {requests?.length === 0 && <p className="mb-0">No companion requests yet.</p>}
    {requests?.length > 0 && <div className="feature-grid">{requests.map(row =>
      <RequestCard key={row.id} row={row} refresh={refresh} />)}</div>}
  </section>
}
