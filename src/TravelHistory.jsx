import { lazy, Suspense, useEffect, useState } from 'react'
import { Award, Compass, Flag, Footprints, Globe2, Landmark, Lock, MapPin, Mountain, Repeat2, Route } from 'lucide-react'
import { Link } from 'react-router-dom'
import CountrySelect, { countryName } from './CountrySelect.jsx'
import { ratingCategories } from '../server/rating-categories.js'
import { api, apiUrl } from './utils.js'
import { summarizeHistory } from './history-summary.js'
import { CountryPhoto } from './CountryComparison.jsx'

const ScratchMap = lazy(() => import('./ScratchMap.jsx'))
const achievements = [
  ['First Adventure', 'Complete your first trip', 'trips', 1, Footprints],
  ['International Explorer', 'Visit a country other than your home country', 'foreign', 1, Flag],
  ['City Explorer', 'Visit five different cities', 'cities', 5, Landmark],
  ['Frequent Traveller', 'Complete ten trips', 'trips', 10, Route],
  ['Continental Explorer', 'Visit three continents', 'continents', 3, Mountain],
  ['World Explorer', 'Visit ten countries', 'countries', 10, Globe2],
  ['Globetrotter', 'Visit twenty-five countries', 'countries', 25, Compass],
  ['Solo Adventurer', 'Complete a solo trip', 'solo', 1, MapPin],
  ['Returning Traveller', 'Record two separate visits to the same country', 'repeat', 2, Repeat2],
]

function Achievements({ progress }) {
  return <section className="surface feature-panel">
    <h2>Travel achievements</h2>
    <ul className="feature-grid list-unstyled mb-0">
      {achievements.map(([title, description, metric, goal, Icon]) => {
        const count = Math.min(progress[metric], goal)
        const unlocked = count === goal
        return <li className={'achievement-card ' + (unlocked ? 'unlocked' : '')} key={title}>
          <div className="achievement-icon"><Icon size={23} aria-hidden="true" />{!unlocked && <Lock size={13} aria-hidden="true" />}</div>
          <div><h3 className="h6 mb-1">{title}</h3><p className="small mb-1">{description}</p>
            {unlocked ? <small className="text-success">Unlocked</small> :
              <><progress aria-label={title + ' progress'} value={count} max={goal} /><small className="ms-2">{count}/{goal}</small></>}
          </div>
        </li>
      })}
    </ul>
  </section>
}

function RatingsForm({ countryCode, city, existing, mutate }) {
  const [scores, setScores] = useState(existing?.scores || {})
  const [busy, setBusy] = useState(false)
  const [saved, setSaved] = useState(false)
  const [error, setError] = useState('')

  async function submit(event) {
    event.preventDefault()
    setError('')
    setSaved(false)
    setBusy(true)
    try {
      await mutate('/history/ratings', { method: 'PUT', body: { countryCode, cityKey: city?.cityKey || '', scores } })
      setSaved(true)
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }

  return <form onSubmit={submit}>
    <fieldset disabled={busy}>
      <legend className="h6">Rate {city?.name || countryName(countryCode)}</legend>
      <div className="row g-2">
        {Object.entries(ratingCategories).map(([key, name]) => <div className="col-6 col-md-4 small" key={key}>
          <label htmlFor={'personal-score-' + key}>{name}</label>
          <select id={'personal-score-' + key} className="form-select form-select-sm mt-1" required value={scores[key] ?? ''}
            onChange={e => { setSaved(false); setScores(old => ({ ...old, [key]: e.target.value ? Number(e.target.value) : '' })) }}>
            <option value="">1–10</option>
            {Array.from({ length: 10 }, (_, i) => <option key={i + 1}>{i + 1}</option>)}
          </select>
        </div>)}
      </div>
      <button className="btn btn-primary mt-3">{busy ? 'Saving…' : 'Save personal rating'}</button>
      {saved && <small className="text-success ms-2" role="status">Saved</small>}
      {error && <p className="text-danger mt-2" role="alert">{error}</p>}
    </fieldset>
  </form>
}

function Ranking({ title, rows, onEdit }) {
  return <section className="surface feature-panel">
    <h2 className="h4"><Award size={21} aria-hidden="true" /> {title}</h2>
    {!rows.length && <p className="text-secondary mb-0">Rate a visited destination to start this leaderboard.</p>}
    <ol className="ranking-list mb-0">
      {rows.map(row => <RankingItem key={row.countryCode + ':' + row.cityKey} row={row} onEdit={onEdit} />)}
    </ol>
  </section>
}

function RankingItem({ row, onEdit }) {
  const [open, setOpen] = useState(false)
  return <li>
    <details onToggle={event => setOpen(event.currentTarget.open)}>
      <summary><img src={apiUrl('/features/flag/' + row.countryCode)} loading="lazy" alt="" />
        <strong>{row.city?.name || countryName(row.countryCode)}</strong>
        <span className="ms-auto">{row.average.toFixed(1)}/10</span></summary>
      {open && <RankingDetail row={row} onEdit={onEdit} />}
    </details>
  </li>
}

function RankingDetail({ row, onEdit }) {
  return <div className="row g-3 ms-0 mt-1 pb-2">
    <div className="col-md-6"><CountryPhoto country={{ code: row.countryCode, name: countryName(row.countryCode) }} city={row.city?.name} /></div>
    <div className="col-md-6">
      <dl className="rating-breakdown small">{Object.entries(ratingCategories).map(([key, label]) =>
        <div key={key}><dt>{label}</dt><dd>{row.scores[key]}/10</dd></div>)}</dl>
      <button className="btn btn-outline-primary btn-sm" onClick={() => onEdit(row)}>Edit rating</button>
    </div>
  </div>
}

export default function TravelHistory({ revision }) {
  const [data, setData] = useState(null)
  const [selected, setSelected] = useState('')
  const [ratingCity, setRatingCity] = useState('')
  const [form, setForm] = useState({ countryCode: '', city: '', visitedOn: '' })
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  async function refresh(signal) {
    const result = await api('/history', { signal })
    if (!signal?.aborted) setData(result)
  }

  useEffect(() => {
    const request = new AbortController()
    refresh(request.signal).catch(err => { if (!request.signal.aborted) setError(err.message) })
    return () => request.abort()
  }, [revision])

  async function mutate(path, options) {
    const result = await api(path, options)
    setData(result)
  }

  async function run(task) {
    setBusy(true)
    setError('')
    try { await task() } catch (err) { setError(err.message) } finally { setBusy(false) }
  }

  function choose(code, city = '') {
    setSelected(code)
    setRatingCity(city)
  }

  function editRating(row) {
    choose(row.countryCode, row.cityKey)
    document.getElementById('history-country')?.focus()
  }

  if (!data) return <p className={error ? 'text-danger' : 'text-secondary'} role={error ? 'alert' : 'status'}>{error || 'Loading travel history…'}</p>

  const summary = summarizeHistory(data)
  const { countries, cities, progress } = summary
  const countryCities = [...cities.values()].filter(city => city.countryCode === selected).sort((a, b) => a.name.localeCompare(b.name))
  const city = countryCities.find(item => item.cityKey === ratingCity)
  const ranking = data.rankings.filter(row => row.cityKey ? cities.has(row.countryCode + ':' + row.cityKey) : countries.has(row.countryCode))
    .map(row => ({
      ...row,
      city: cities.get(row.countryCode + ':' + row.cityKey),
      average: Object.keys(ratingCategories).reduce((sum, key) => sum + row.scores[key], 0) / Object.keys(ratingCategories).length,
    })).sort((a, b) => b.average - a.average)
  const selectedRating = ranking.find(row => row.countryCode === selected && row.cityKey === (city?.cityKey || ''))

  return <div className="d-grid gap-4 mt-4">
    <section className="surface feature-panel">
      <h2>World scratch map</h2>
      <p>Select a country to see your completed trips, visited cities and personal ratings.</p>
      <div className="row row-cols-2 row-cols-md-4 g-2 mb-3">
        {[[progress.countries, 'Countries & territories'], [progress.continents, 'Continents'], [progress.cities, 'Cities'], [summary.percent.toFixed(1) + '%', 'World explored']].map(([value, label]) =>
          <div key={label}><div className="stat-tile"><strong>{value}</strong><span>{label}</span></div></div>)}
      </div>
      <Suspense fallback={<p role="status">Drawing world map…</p>}><ScratchMap visited={countries} selected={selected} onSelect={choose} /></Suspense>
      <p className="small text-secondary mt-2">Green shows visited destinations. The gold outline marks your selection. World percentage uses {summary.worldStateCount} sovereign states.</p>
      <label className="form-label" htmlFor="history-country">Explore a country</label>
      <CountrySelect id="history-country" value={selected} required={false} onChange={choose} />
      {selected && <div className="border-top pt-3 mt-3">
        <h3 className="h5">{countryName(selected)}</h3>
        {data.completed.filter(trip => trip.visitedCountryCode === selected).map(trip => <p className="mb-1" key={trip._id}>
          <Link to={'/planner/' + trip._id}>{trip.title}</Link> · {trip.startDate} to {trip.endDate}
        </p>)}
        {countryCities.length > 0 && <p className="mb-1">Visited cities · {countryCities.map(item => item.name).join(', ')}</p>}
        {data.manual.filter(visit => visit.countryCode === selected).map(visit => <div key={visit._id} className="d-flex align-items-center flex-wrap gap-2">
          <span>{visit.city || countryName(selected)}{visit.visitedOn && ' · ' + visit.visitedOn}</span>
          <button className="btn btn-link btn-sm" disabled={busy} onClick={() => run(() => mutate('/history/visits/' + visit._id, { method: 'DELETE' }))}>Remove visit</button>
        </div>)}
        {data.legacyCountries.includes(selected) && <button className="btn btn-link btn-sm" disabled={busy} onClick={() => run(async () => {
          await api('/trips/passport/' + selected, { method: 'PUT', body: { visited: false } })
          await refresh()
        })}>Remove earlier manually added visit</button>}
        {countries.has(selected) ? <>
          <label className="form-label mt-2" htmlFor="rating-destination">Personal rating for</label>
          <select className="form-select mb-3" id="rating-destination" value={ratingCity} onChange={e => setRatingCity(e.target.value)}>
            <option value="">{countryName(selected)}</option>
            {countryCities.map(item => <option value={item.cityKey} key={item.cityKey}>{item.name}</option>)}
          </select>
          <RatingsForm key={selected + ':' + ratingCity} countryCode={selected} city={city} existing={selectedRating} mutate={mutate} />
        </> : <p className="text-secondary mb-0">No visits recorded for this country.</p>}
      </div>}
    </section>
    <section className="surface feature-panel">
      <h2 className="h4">Add a past visit</h2>
      <form onSubmit={event => { event.preventDefault(); run(async () => {
        await mutate('/history/visits', { method: 'POST', body: form })
        choose(form.countryCode)
        setForm({ countryCode: '', city: '', visitedOn: '' })
      }) }}>
        <fieldset className="row g-3 align-items-end" disabled={busy}>
          <div className="col-md"><label className="form-label" htmlFor="visit-country">Country</label>
            <CountrySelect id="visit-country" value={form.countryCode} onChange={countryCode => setForm({ ...form, countryCode })} /></div>
          <div className="col-md"><label className="form-label" htmlFor="visit-city">City (optional)</label>
            <input className="form-control" id="visit-city" value={form.city} maxLength={100} onChange={e => setForm({ ...form, city: e.target.value })} /></div>
          <div className="col-md"><label className="form-label" htmlFor="visit-date">Visit date (optional)</label>
            <input type="date" className="form-control" id="visit-date" value={form.visitedOn} onChange={e => setForm({ ...form, visitedOn: e.target.value })} /></div>
          <div className="col-md-auto"><button className="btn btn-primary">Add visit</button></div>
        </fieldset>
      </form>
      <div className="mt-3">
        <label className="form-label" htmlFor="home-country">Home country for International Explorer</label>
        <CountrySelect id="home-country" value={data.homeCountryCode || ''} required={false} onChange={countryCode => run(async () => {
          await api('/history/home-country', { method: 'PUT', body: { countryCode } })
          await refresh()
        })} />
      </div>
      {error && <p className="text-danger mt-2" role="alert">{error}</p>}
    </section>
    <Achievements progress={progress} />
    <Ranking title="My Top Countries" rows={ranking.filter(row => !row.cityKey)} onEdit={editRating} />
    <Ranking title="My Top Cities" rows={ranking.filter(row => row.cityKey)} onEdit={editRating} />
  </div>
}
