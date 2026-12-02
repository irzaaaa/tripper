import { useEffect, useState } from 'react'
import { FeedbackThread } from './Feedback.jsx'
import { feedbackCategories, feedbackFeatures, feedbackStatuses } from '../server/feedback-options.js'
import { api } from './utils.js'

const initialFilters = { from: '', to: '', topic: '', feature: '', rating: '', status: '' }
const sentiments = [
  ['positive', 'Positive', '#23765b'], ['neutral', 'Neutral', '#bc8b43'], ['negative', 'Negative', '#944b55'],
]

function SentimentChart({ sentiment, rated }) {
  const [active, setActive] = useState('')
  let previous = 0
  const parts = sentiments.map(([key, label, color]) => {
    const percent = rated ? 100 * sentiment[key] / rated : 0
    const result = { key, label, color, percent, start: previous, end: previous + percent }
    previous += percent
    return result
  })
  if (!rated) return <p className="text-secondary">No overall ratings for these filters.</p>
  const selected = parts.find(part => part.key === active)
  const gradient = parts.map(part => part.color + ' ' + part.start + '% ' + part.end + '%').join(', ')
  return <div className="sentiment-chart">
    <div className="sentiment-pie" style={{ background: 'conic-gradient(' + gradient + ')' }} aria-hidden="true">
      <strong>{selected ? selected.percent.toFixed(1) + '%' : rated + ' rated'}</strong>
    </div>
    <div>{parts.map(({ key, label, color, percent }) => <button type="button" key={key} className="chart-legend"
      aria-pressed={active === key} onClick={() => setActive(active === key ? '' : key)}>
      <span style={{ backgroundColor: color }} aria-hidden="true" /> {label} {percent.toFixed(1)}%
    </button>)}</div>
  </div>
}

function FeatureChart({ rows }) {
  const [selected, setSelected] = useState('')
  if (!rows.some(row => row.count)) return <p className="text-secondary">No feature ratings for these filters.</p>
  return <div className="feature-bars">
    {rows.map(row => <div key={row.key}>
      <button className="feature-bar" type="button" aria-pressed={selected === row.key} onClick={() => setSelected(selected === row.key ? '' : row.key)}>
        <span>{row.name}</span><span className="feature-meter" aria-hidden="true"><span style={{ width: 20 * (row.average || 0) + '%' }} /></span>
        <strong>{row.average === null ? '—' : row.average.toFixed(1)}</strong>
      </button>
      {selected === row.key && <p className="small text-secondary mb-1">{row.count} {row.count === 1 ? 'rating' : 'ratings'}{row.average !== null && ' · ' + row.average.toFixed(2) + '/5 average'}</p>}
    </div>)}
  </div>
}

function TrendsChart({ trends }) {
  const [highlight, setHighlight] = useState('')
  if (!trends.length) return <p className="text-secondary">No submissions for these filters.</p>
  const observed = new Map(trends)
  const points = []
  const last = trends.at(-1)[0]
  const first = new Date(trends[0][0] + '-01T00:00:00Z')
  while (first.toISOString().slice(0, 7) <= last) {
    const month = first.toISOString().slice(0, 7)
    points.push([month, observed.get(month) || 0])
    first.setUTCMonth(first.getUTCMonth() + 1)
  }
  const top = Math.max(1, ...points.map(([, count]) => count))
  const x = index => points.length === 1 ? 320 : 24 + index * 592 / (points.length - 1)
  const y = count => 157 - 132 * count / top
  const active = points.find(([month]) => month === highlight) || points.at(-1)
  return <>
    <svg className="trend-chart" viewBox="0 0 640 184" aria-label="Monthly feedback submissions" role="group">
      <path d="M24 157H616 M24 25V157" className="trend-axis" />
      <polyline points={points.map(([, count], index) => x(index) + ',' + y(count)).join(' ')} className="trend-line" />
      {points.map(([month, count], index) => <circle key={month} tabIndex={0} role="button" aria-label={month + ', ' + count + ' submissions'}
        cx={x(index)} cy={y(count)} r={active[0] === month ? 6 : 4} onFocus={() => setHighlight(month)}
        onPointerEnter={() => setHighlight(month)} onClick={() => setHighlight(month)}
        onKeyDown={event => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); setHighlight(month) } }}>
        <title>{month} · {count}</title>
      </circle>)}
    </svg>
    <div className="d-flex justify-content-between small"><span>{points[0][0]}</span><span>{last}</span></div>
    <p className="mb-0 mt-2" role="status"><strong>{active[0]}</strong> · {active[1]} submissions</p>
  </>
}

function Analytics({ data, search }) {
  const [analysis, setAnalysis] = useState(null)
  const [analysisError, setAnalysisError] = useState('')
  const [busy, setBusy] = useState(false)
  const analysisUrl = '/feedback/analysis?' + search
  useEffect(() => { setAnalysis(null); setAnalysisError('') }, [search, data?.total, data?.pending])

  async function analyze() {
    setBusy(true)
    setAnalysisError('')
    try {
      setAnalysis(await api(analysisUrl))
    } catch (err) {
      setAnalysisError(err.message)
    } finally {
      setBusy(false)
    }
  }

  if (!data) return <p role="status">Loading analytics…</p>
  const tiles = [
    ['Submissions', data.total], ['Overall rating', data.average === null ? '—' : data.average.toFixed(1) + '/5'],
    ['Pending complaints', data.pending], ['Resolved complaints', data.resolved],
    ['Resolution rate', data.resolutionRate === null ? '—' : data.resolutionRate.toFixed(1) + '%'],
  ]
  return <>
    <div className="feature-grid mt-3">
      {tiles.map(([label, value]) => <div className="stat-tile" key={label}><strong>{value}</strong><span>{label}</span></div>)}
    </div>
    <div className="row g-3 mt-1">
      <div className="col-md-5"><h3 className="h5">Sentiment</h3><SentimentChart sentiment={data.sentiment} rated={data.rated} /></div>
      <div className="col-md-7"><h3 className="h5">Average rating by feature</h3><FeatureChart rows={data.featureAverages} /></div>
      <div className="col-lg-6"><h3 className="h5">Monthly feedback trends</h3><TrendsChart trends={data.trends} /></div>
      <div className="col-lg-6">
        <h3 className="h5">Most appreciated features</h3>
        {data.appreciated.length ? <ul>{data.appreciated.slice(0, 5).map(row => <li key={row.key}>{row.name} · {row.average.toFixed(1)}/5</li>)}</ul> :
          <p className="text-secondary">No features average at least 4/5 in this view.</p>}
        <h3 className="h5">Frequently reported problems</h3>
        {data.problems.length ? <ul>{data.problems.slice(0, 6).map(([name, count]) => <li key={name}>{name} · {count}</li>)}</ul> :
          <p className="text-secondary">No problems flagged in this view.</p>}
      </div>
    </div>
    <div className="border-top mt-3 pt-3">
      <button className="btn btn-outline-primary" disabled={busy} onClick={analyze}>{busy ? 'Analysing…' : 'Summarize recurring feedback'}</button>
      {analysis && <div className="mt-2" role="status"><strong>{analysis.mode}</strong><p className="feedback-message">{analysis.summary}</p></div>}
      {analysisError && <p role="alert" className="text-danger">{analysisError}</p>}
    </div>
  </>
}

function AdminCase({ entry, reload }) {
  const [status, setStatus] = useState(entry.status)
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  async function submit(event) {
    event.preventDefault()
    setError('')
    setBusy(true)
    try {
      await api('/feedback/admin/' + entry.id, { method: 'PATCH', body: { status, text } })
      setText('')
      reload()
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }
  return <details className="companion-card my-2">
    <summary><strong>{entry.trackingId || 'Earlier submission'}</strong> · {entry.topic} · {entry.status} · {new Date(entry.createdAt).toLocaleDateString()}</summary>
    <div className="mt-2">
      <p>{entry.rating ? 'Overall ' + entry.rating + '/5' : 'Overall rating unavailable'}
        {entry.bookingScore && ' · Booking ' + entry.bookingScore + '/10'}
        {entry.email && ' · Contact ' + entry.email}</p>
      {entry.usedFor && <p>{entry.usedFor} · {entry.ease} · {entry.bookingStatus}</p>}
      {Object.entries(entry.featureRatings || {}).map(([key, value]) => <div key={key}>
        <strong>{feedbackFeatures[key]?.name || key} · {value}/5</strong>
        <ul className="small">{feedbackFeatures[key]?.questions.map(([question, label]) => <li key={question}>{label} {entry.answers?.[question]}</li>)}</ul>
      </div>)}
      <FeedbackThread entry={entry} />
      <form onSubmit={submit}>
        <div className="row g-2">
          <div className="col-md-4"><label htmlFor={'support-status-' + entry.id}>Status</label>
            <select id={'support-status-' + entry.id} className="form-select mt-1" value={status} onChange={e => setStatus(e.target.value)}>
              {feedbackStatuses.map(item => <option key={item}>{item}</option>)}
            </select>
          </div>
          <label className="col-md-8">Reply<textarea className="form-control mt-1" rows={2} value={text}
            maxLength={1500} onChange={e => setText(e.target.value)} /></label>
        </div>
        <button className="btn btn-primary mt-2" disabled={busy || (!text.trim() && status === entry.status)}>Save update</button>
        {error && <p className="text-danger" role="alert">{error}</p>}
      </form>
    </div>
  </details>
}

export default function FeedbackAdmin() {
  const [filters, setFilters] = useState(initialFilters)
  const [stats, setStats] = useState(null)
  const [inbox, setInbox] = useState(null)
  const [reports, setReports] = useState(null)
  const [reportError, setReportError] = useState('')
  const [error, setError] = useState('')
  const [page, setPage] = useState(1)
  const [revision, setRevision] = useState(0)
  const search = new URLSearchParams(filters).toString()

  useEffect(() => {
    const controller = new AbortController()
    async function refresh() {
      try {
        const [data, messages] = await Promise.all([
          api('/feedback/analytics?' + search, { signal: controller.signal }),
          api('/feedback/admin?' + search + '&page=' + page, { signal: controller.signal }),
        ])
        if (!controller.signal.aborted) { setStats(data); setInbox(messages); setError('') }
      } catch (err) {
        if (!controller.signal.aborted) setError(err.message)
      }
    }
    refresh()
    const timer = setInterval(refresh, 15000)
    return () => { clearInterval(timer); controller.abort() }
  }, [search, page, revision])

  function change(event) {
    setFilters({ ...filters, [event.target.name]: event.target.value })
    setPage(1)
    setStats(null)
    setInbox(null)
  }

  async function loadReports() {
    setReportError('')
    try { setReports((await api('/companions/reports')).reports) } catch (err) { setReportError(err.message) }
  }

  return <div className="d-grid gap-4 mt-4">
    <section id="feedback-analytics" className="surface feature-panel">
      <h2>Feedback analytics</h2>
      <div className="row g-2">
        {[['from', 'From'], ['to', 'Through']].map(([key, label]) => <label className="col-6 col-lg-2" key={key}>{label}
          <input name={key} className="form-control" type="date" value={filters[key]} onChange={change} /></label>)}
        {[
          ['topic', 'Category', feedbackCategories.map(value => [value, value])],
          ['feature', 'Feature', Object.entries(feedbackFeatures).map(([key, feature]) => [key, feature.name])],
          ['rating', 'Overall rating', [1, 2, 3, 4, 5].map(value => [value, value + '/5'])],
          ['status', 'Status', feedbackStatuses.map(value => [value, value])],
        ].map(([key, label, options]) => <label className="col-6 col-lg-2" key={key}>{label}
          <select className="form-select" name={key} value={filters[key]} onChange={change}><option value="">All</option>
            {options.map(([value, name]) => <option key={value} value={value}>{name}</option>)}
          </select></label>)}
      </div>
      {error ? <p className="text-danger" role="alert">{error}</p> : <Analytics data={stats} search={search} />}
    </section>
    <section className="surface feature-panel">
      <h2>Feedback inbox</h2>
      {inbox?.entries.length === 0 && <p className="mb-0">No feedback matches these filters.</p>}
      {inbox?.entries.map(entry => <AdminCase key={entry.id} entry={entry} reload={() => setRevision(value => value + 1)} />)}
      {inbox?.count > 30 && <div className="d-flex align-items-center gap-2 mt-3">
        <button className="btn btn-outline-primary btn-sm" disabled={page <= 1} onClick={() => setPage(page - 1)}>Previous</button>
        <span>Page {page} of {Math.ceil(inbox.count / 30)}</span>
        <button className="btn btn-outline-primary btn-sm" disabled={page * 30 >= inbox.count} onClick={() => setPage(page + 1)}>Next</button>
      </div>}
    </section>
    <section className="surface feature-panel">
      <h2>Companion reports</h2>
      <button className="btn btn-outline-primary" onClick={loadReports}>Load reports</button>
      {reportError && <p className="text-danger" role="alert">{reportError}</p>}
      {reports?.length === 0 && <p className="mt-2 mb-0">No reports submitted.</p>}
      {reports?.map(report => <article className="border-top mt-2 pt-2" key={report._id}>
        <strong>{report.reporter?.name} reported {report.reported?.name}</strong>
        <p className="feedback-message">{report.reason}</p>
        <small>{new Date(report.createdAt).toLocaleString()}</small>
      </article>)}
    </section>
  </div>
}
