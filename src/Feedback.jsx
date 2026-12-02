import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { Star } from 'lucide-react'
import { api } from './utils.js'
import { useNotice } from './ActionNotice.jsx'
import { feedbackCategories, feedbackFeatures, feedbackStatuses, surveyChoices } from '../server/feedback-options.js'

const reactions = [
  ['😞', 'Very dissatisfied', 'Tell us where the experience fell short.'],
  ['🙁', 'Dissatisfied', 'We’d like to know what we can improve.'],
  ['😐', 'Neutral', 'Tell us what worked and what could be better.'],
  ['🙂', 'Satisfied', 'We’d like to know what worked well for you.'],
  ['😄', 'Very satisfied', 'Tell us what you enjoyed most.'],
]
const blank = { topic: 'General feedback', rating: 0, features: [], featureRatings: {}, answers: {},
  message: '', email: '', reaction: '', bookingScore: 5, anonymous: false }

function StarRating({ name, value, onChange }) {
  return <div className="star-rating" aria-label={'Rate ' + name} role="group">
    {[1, 2, 3, 4, 5].map(score => <button type="button" key={score} className={score <= value ? 'filled' : ''}
      aria-pressed={score === value} aria-label={score + ' out of 5 for ' + name} onClick={() => onChange(score)}>
      <Star size={24} aria-hidden="true" />
    </button>)}
  </div>
}

export function useFeedbackNotifications(userId) {
  const [notice, setNotice] = useState({ userId: null, unread: 0 })
  useEffect(() => {
    if (!userId) return
    const request = new AbortController()
    const sync = () => api('/feedback/notifications', { signal: request.signal })
      .then(({ unread }) => { if (!request.signal.aborted) setNotice({ userId, unread }) }).catch(() => {})
    sync()
    const timer = setInterval(sync, 15000)
    window.addEventListener('focus', sync)
    window.addEventListener('tripcraft-feedback-seen', sync)
    return () => {
      request.abort()
      clearInterval(timer)
      window.removeEventListener('focus', sync)
      window.removeEventListener('tripcraft-feedback-seen', sync)
    }
  }, [userId])
  return notice.userId === userId ? notice.unread : 0
}

export function FeedbackThread({ entry }) {
  const current = feedbackStatuses.indexOf(entry.status)
  const [stage, setStage] = useState('')
  const milestones = stage ? entry.events.filter(event => event.status === stage) : entry.events
  return <>
    <ol className="feedback-timeline" aria-label="Feedback status">
      {feedbackStatuses.map((status, index) => <li key={status} className={index <= current ? 'reached' : ''}>
        <button type="button" aria-current={status === entry.status ? 'step' : undefined}
          aria-pressed={stage === status} onClick={() => setStage(stage === status ? '' : status)}>{status}</button>
      </li>)}
    </ol>
    {entry.message && <p className="feedback-message">{entry.message}</p>}
    {entry.reaction && <p className="feedback-message">{entry.reaction}</p>}
    {milestones.length > 0 ? <ul className="private-messages list-unstyled">
      {milestones.map((event, index) => <li key={index}>
        <strong>{event.actor === 'admin' ? 'Tripper support' : 'Traveller'}</strong>
        {event.status && <p className="mb-1">Status changed to {event.status}.</p>}
        {event.text && <p className="feedback-message mb-0">{event.text}</p>}
        <small>{new Date(event.sentAt).toLocaleString()}</small>
      </li>)}
    </ul> : <p className="text-secondary">{stage ? 'No support updates for this stage.' : 'No replies yet.'}</p>}
  </>
}

function MyFeedback({ revision }) {
  const [entries, setEntries] = useState(null)
  const [selected, setSelected] = useState('')
  const [reply, setReply] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const current = entries?.find(entry => entry.id === selected)

  useEffect(() => {
    const request = new AbortController()
    const sync = () => api('/feedback/mine', { signal: request.signal })
      .then(data => { if (!request.signal.aborted) setEntries(data.entries) })
      .catch(err => { if (!request.signal.aborted) setError(err.message) })
    sync()
    const timer = setInterval(sync, 12000)
    return () => { clearInterval(timer); request.abort() }
  }, [revision])

  function update(row) {
    setEntries(old => old.map(entry => entry.id === row.id && entry.notificationVersion <= row.notificationVersion ? row : entry))
  }

  async function open(entry) {
    setSelected(entry.id)
    setReply('')
    setError('')
    if (!entry.unread) return
    try {
      update(await api('/feedback/mine/' + entry.id + '/seen', { method: 'POST', body: { version: entry.notificationVersion } }))
      window.dispatchEvent(new Event('tripcraft-feedback-seen'))
    } catch (err) {
      setError(err.message)
    }
  }

  async function send(event) {
    event.preventDefault()
    setBusy(true)
    setError('')
    try {
      update(await api('/feedback/mine/' + selected + '/reply', { method: 'POST', body: { text: reply } }))
      setReply('')
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }

  return <section id="my-feedback" className="surface feature-panel mt-4">
    <h2>My feedback</h2>
    {error && <p role="alert" className="text-danger">{error}</p>}
    {!entries && !error && <p role="status">Loading feedback…</p>}
    {entries?.length === 0 && <p className="mb-0">Feedback sent from your account appears here.</p>}
    {entries?.length > 0 && <ul className="list-unstyled">
      {entries.map(entry => <li key={entry.id} className="border-bottom py-2">
        <button type="button" className="btn btn-link text-start p-0" onClick={() => open(entry)} aria-expanded={selected === entry.id}>
          <strong>{entry.trackingId || entry.topic}</strong> · {new Date(entry.createdAt).toLocaleDateString()} · {entry.status}
          {entry.unread && <span className="support-unread ms-2">New update</span>}
        </button>
      </li>)}
    </ul>}
    {current && <div className="mt-3">
      <FeedbackThread key={current.id} entry={current} />
      <form onSubmit={send}>
        <label className="form-label" htmlFor="feedback-reply">Reply to Tripper support</label>
        <textarea className="form-control" id="feedback-reply" value={reply} maxLength={1500} rows={2}
          onChange={e => setReply(e.target.value)} />
        <button className="btn btn-primary mt-2" disabled={busy || !reply.trim()}>Send reply</button>
      </form>
    </div>}
  </section>
}

export default function Feedback({ user }) {
  const [form, setForm] = useState(blank)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [revision, setRevision] = useState(0)
  const { armSound, showNotice } = useNotice()
  const set = (key, value) => setForm(current => ({ ...current, [key]: value }))
  const fields = [['rating', Boolean(form.rating)]]
  if (form.topic !== 'General feedback') fields.push(['comments', Boolean(form.message.trim() || form.reaction.trim())])
  for (const key of form.features) {
    fields.push([key, Boolean(form.featureRatings[key])])
    for (const [question] of feedbackFeatures[key].questions) fields.push([question, Boolean(form.answers[question])])
  }
  const progress = Math.round(100 * fields.filter(([, done]) => done).length / fields.length)

  function toggle(key) {
    set('features', form.features.includes(key) ? form.features.filter(item => item !== key) : [...form.features, key])
  }

  async function submit(event) {
    event.preventDefault()
    if (busy || progress < 100) return
    armSound()
    setBusy(true)
    setError('')
    try {
      const result = await api('/feedback', {
        method: 'POST', body: { ...form, bookingScore: form.features.includes('booking') && form.answers.bookingSuccess !== 'Not applicable' ? form.bookingScore : undefined },
      })
      setForm(blank)
      setRevision(value => value + 1)
      showNotice({ title: 'Feedback received', message: result.trackingId + '. ' +
        (result.linked ? 'Follow your submission in My feedback.' : 'Save this tracking ID for your records.') })
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }

  return <section className="site-container page-section">
    <header className="page-intro"><h1>Feedback</h1>
      <p>Tell us how Tripper worked for you, or get help from Tripper support.</p>
      {user ? <a href="#my-feedback">Go to my feedback</a> : <Link to="/login?next=%2Ffeedback">Sign in to track feedback and receive replies</Link>}
    </header>
    <form className="surface feature-panel" onSubmit={submit}>
      <fieldset disabled={busy}>
        <div className="d-flex align-items-center gap-3 mb-4">
          <progress className="survey-progress" value={progress} max={100} aria-label="Survey completion" />
          <span>{progress}% complete</span>
        </div>
        <fieldset>
          <legend className="h4">How was your experience?</legend>
          <div className="emoji-rating">
            {reactions.map(([emoji, label], index) => <button type="button" key={label} aria-pressed={form.rating === index + 1}
              onClick={() => setForm(current => ({
                ...current, rating: index + 1,
                reaction: (current.rating <= 2 && index + 1 <= 2) || (current.rating >= 4 && index + 1 >= 4) ? current.reaction : '',
              }))}>
              <span aria-hidden="true">{emoji}</span><small>{label}</small>
            </button>)}
          </div>
          {form.rating > 0 && <p role="status" className="mt-2">{reactions[form.rating - 1][2]}</p>}
          {(form.rating <= 2 || form.rating >= 4) && form.rating > 0 && <label className="form-label w-100 mt-2">
            {form.rating <= 2 ? 'What went wrong, and what could we improve?' : 'What did you enjoy most about Tripper?'}
            <textarea className="form-control mt-1" rows={2} value={form.reaction} maxLength={1000} onChange={e => set('reaction', e.target.value)} />
          </label>}
        </fieldset>

        <fieldset className="mt-4">
          <legend className="h4">Which features did you use?</legend>
          <div className="feature-grid">
            {Object.entries(feedbackFeatures).map(([key, feature]) => <label className="form-check feedback-feature" key={key}>
              <input className="form-check-input" type="checkbox" checked={form.features.includes(key)} onChange={() => toggle(key)} /> {feature.name}
            </label>)}
          </div>
        </fieldset>

        {form.features.map(key => {
          const feature = feedbackFeatures[key]
          return <fieldset className="survey-feature mt-3" key={key}>
            <legend className="h5">{feature.name}</legend>
            <StarRating name={feature.name} value={form.featureRatings[key] || 0}
              onChange={value => set('featureRatings', { ...form.featureRatings, [key]: value })} />
            <div className="row g-2 mt-1">
              {feature.questions.map(([question, label]) => <label className="col-md" key={question}>{label}
                <select className="form-select mt-1" value={form.answers[question] || ''} required
                  onChange={e => set('answers', { ...form.answers, [question]: e.target.value })}>
                  <option value="">Choose an answer</option>
                  {surveyChoices.map(choice => <option key={choice}>{choice}</option>)}
                </select>
              </label>)}
            </div>
            {key === 'booking' && form.answers.bookingSuccess && form.answers.bookingSuccess !== 'Not applicable' && <div className="mt-3">
              <label className="form-label" htmlFor="booking-score">Booking experience <strong>{form.bookingScore}/10</strong></label>
              <input type="range" id="booking-score" className="form-range" min="1" max="10" value={form.bookingScore}
                onChange={e => set('bookingScore', Number(e.target.value))} />
            </div>}
          </fieldset>
        })}

        <div className="row g-3 mt-3">
          <label className="col-md-6">Feedback type
            <select className="form-select mt-1" value={form.topic} onChange={e => set('topic', e.target.value)}>
              {feedbackCategories.map(topic => <option key={topic}>{topic}</option>)}
            </select>
          </label>
          <label className="col-md-6">Email (optional, visible to support)
            <input className="form-control mt-1" type="email" value={form.email} maxLength={254}
              onChange={e => set('email', e.target.value)} />
          </label>
          <label className="col-12">Anything else to share?
            <textarea className="form-control mt-1" rows={4} value={form.message} maxLength={2000} onChange={e => set('message', e.target.value)} />
          </label>
        </div>
        {user && <label className="form-check mt-3"><input className="form-check-input" type="checkbox" checked={form.anonymous}
          onChange={e => set('anonymous', e.target.checked)} /> Submit without linking this feedback to my account</label>}
        <button className="btn btn-primary mt-3" disabled={progress < 100}>{busy ? 'Sending…' : 'Send feedback'}</button>
        {error && <p className="text-danger mt-2" role="alert">{error}</p>}
      </fieldset>
    </form>
    {user && <MyFeedback key={user._id} revision={revision} />}
  </section>
}
