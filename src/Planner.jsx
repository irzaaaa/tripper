import TravelWallet from './TravelWallet.jsx'
import { CompanionMatches } from './CompanionMatches.jsx'
import { countryName } from './CountrySelect.jsx'
import { countryCodeForName, destinationCityName, normalizePlaceName, visitedCityKey } from '../server/trip-destination.js'
import { useNotice } from './ActionNotice.jsx'
import { useEffect, useRef, useState } from 'react'
import { Link, useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { CalendarDays, Check, ChevronRight, ListPlus, MapPin, Plus, Sparkles, Trash2, Wallet } from 'lucide-react'
import { budgetTotals, dateRange, MAX_BUDGET, MAX_DAY_ACTIVITIES, MAX_TRAVELERS, MAX_TRIP_COST, MAX_TRIP_DAYS } from '../server/travel.js'
import { api, categories, money } from './utils.js'
import { DestinationSearch, localCities } from './DestinationSearch.jsx'
import PlacesMap, { mapSearch } from './PlacesMap.jsx'
import { DatePicker, SelectMenu } from './TripControls.jsx'
import './planner.css'

const expenseFields = [
  ['accommodation', 'Accommodation'],
  ['food', 'Food'],
  ['transportation', 'Transportation']
]

const dayFormat = new Intl.DateTimeFormat('en-PK', {
  weekday: 'long',
  day: 'numeric',
  month: 'short',
  timeZone: 'UTC'
})

let activityNumber = 0

function makeActivity(activity = { name: '', category: '', cost: 0, time: '' }) {
  activityNumber += 1
  return { ...activity, key: activityNumber }
}

function forEditor(trip) {
  return {
    ...trip,
    days: trip.days.map((day) => ({
      ...day,
      activities: day.activities.map(makeActivity)
    }))
  }
}

const pakistanRegions = new Set([
  'Gilgit-Baltistan', 'Punjab', 'Islamabad Capital Territory', 'Khyber Pakhtunkhwa', 'Sindh', 'Azad Jammu and Kashmir', 'Balochistan',
])

function catalogueCountry(destination) {
  return countryCodeForName(destination.region) || (pakistanRegions.has(destination.region) ? 'PK' : '')
}

function inferDestination(name) {
  const parts = name.split(',')
  const qualifier = parts.at(-1).trim()
  const city = parts[0].trim()
  const code = countryCodeForName(qualifier) ||
    (parts.length > 1 && /^[A-Z]{2}$/.test(qualifier) && countryName(qualifier) !== qualifier ? qualifier : '') ||
    localCities.find(item => normalizePlaceName(item.name) === normalizePlaceName(city))?.countryCode || ''
  return { destinationCountryCode: code, destinationCity: destinationCityName(name, code) }
}

function settingsFrom(trip, destinationId = '', initialPlace = '') {
  const destinationName = trip?.destinationName || initialPlace
  const inferred = inferDestination(destinationName)
  return {
    title: trip?.title ?? '',
    destinationId: trip?.destinationId ?? destinationId,
    destinationName,
    startDate: trip?.startDate ?? '',
    endDate: trip?.endDate ?? '',
    travelers: trip?.travelers ?? 1,
    budget: trip?.budget ?? '',
    preferences: trip?.preferences ?? [],
    travelMode: trip?.travelMode ?? 'private',
    destinationCountryCode: trip?.destinationCountryCode || inferred.destinationCountryCode,
    destinationCity: trip?.destinationCity || inferred.destinationCity,
  }
}

function plannerDates(settings) {
  try {
    return dateRange(settings.startDate, settings.endDate)
  } catch {
    return []
  }
}

function finalAllowedDate(startDate) {
  if (!startDate) return undefined
  const date = new Date(startDate + 'T00:00:00Z')
  if (Number.isNaN(date.getTime())) return undefined
  date.setUTCDate(date.getUTCDate() + MAX_TRIP_DAYS - 1)
  return date.toISOString().slice(0, 10)
}

function readDraft(key) {
  try {
    const saved = JSON.parse(sessionStorage.getItem(key))
    return saved ? { settings: { ...settingsFrom(saved.trip || saved.settings), ...saved.settings },
      trip: saved.trip ? forEditor(saved.trip) : null } : null
  } catch {
    return null
  }
}

function SignInPrompt({ next }) {
  return (
    <div className="surface planner-empty">
      <div className="planner-empty-icon"><CalendarDays size={25} /></div>
      <h2>Sign in to open this trip</h2>
      <p>Your saved itineraries are available when you sign in.</p>
      <Link className="btn btn-primary" to={'/login?next=' + encodeURIComponent(next)}>Sign in</Link>
    </div>
  )
}

function TripSettings({ settings, setSettings, destinations, trip, duration, pending, feedback, listing }) {
  const countryCode = settings.countryQuery === undefined ? settings.destinationCountryCode : ''
  const citySuggestions = (destinations || []).map(destination => ({
    name: destination.name, label: destination.name, kind: 'City', countryCode: catalogueCountry(destination), destinationId: destination._id,
  }))
  const update = (field) => (event) => setSettings({ ...settings, [field]: event.target.value })
  function togglePreference(category) {
    const preferences = settings.preferences.includes(category)
      ? settings.preferences.filter((item) => item !== category)
      : [...settings.preferences, category]
    setSettings({ ...settings, preferences })
  }

  return (
    <fieldset className="surface planner-panel" disabled={Boolean(pending)}>
      <legend className="planner-heading"><MapPin size={20} /> Trip details</legend>
      <div className="row g-3">
        <div className="col-md-6">
          <label className="form-label" htmlFor="trip-country">Destination country</label>
          <DestinationSearch id="trip-country" mode="country" required
            value={settings.countryQuery ?? countryName(settings.destinationCountryCode)}
            onChange={countryQuery => setSettings({ ...settings, countryQuery })}
            onSelect={place => {
              const changed = settings.destinationCountryCode && settings.destinationCountryCode !== place.countryCode
              setSettings({
                ...settings, countryQuery: undefined, destinationCountryCode: place.countryCode,
                ...(changed && { destinationCity: '', destinationName: '', destinationId: '', placeId: '' }),
              })
            }} />
        </div>
        <div className="col-md-6">
          <label className="form-label" htmlFor="trip-city">Destination city</label>
          <DestinationSearch id="trip-city" mode="city" countryCode={countryCode} suggestions={citySuggestions} required
            disabled={!countryCode} value={settings.destinationCity}
            onChange={destinationCity => setSettings({ ...settings, destinationCity, destinationName: '', destinationId: '', placeId: '' })}
            onSelect={place => {
              const curated = citySuggestions.find(candidate => candidate.countryCode === countryCode &&
                normalizePlaceName(candidate.name) === normalizePlaceName(place.name))
              setSettings({
                ...settings, destinationCity: place.name, destinationName: place.label,
                destinationId: place.destinationId || curated?.destinationId || '', placeId: place.id || '',
              })
            }} />
        </div>
        <div className="col-md-6">
          <label className="form-label" htmlFor="trip-title">Trip name <span className="planner-optional">optional</span></label>
          <input id="trip-title" className="form-control" value={settings.title} onChange={update('title')} maxLength={100} placeholder="e.g. Weekend in Hunza" />
        </div>
        <div className="col-6">
          <label className="form-label" htmlFor="trip-start">Start date</label>
          <DatePicker id="trip-start" value={settings.startDate} onChange={startDate => {
            const endDate = settings.endDate >= startDate && settings.endDate <= finalAllowedDate(startDate) ? settings.endDate : ''
            setSettings({ ...settings, startDate, endDate })
          }} />
        </div>
        <div className="col-6">
          <label className="form-label" htmlFor="trip-end">End date</label>
          <DatePicker id="trip-end" value={settings.endDate} min={settings.startDate} max={finalAllowedDate(settings.startDate)}
            onChange={endDate => setSettings({ ...settings, endDate })} />
        </div>
        <div className="col-6">
          <label className="form-label" htmlFor="trip-travelers">Travellers</label>
          <input id="trip-travelers" className="form-control" type="number" inputMode="numeric" min="1" max={MAX_TRAVELERS} value={settings.travelers} onChange={update('travelers')} required />
        </div>
        <div className="col-6">
          <label className="form-label" htmlFor="trip-budget">Budget <span className="planner-optional">PKR</span></label>
          <input id="trip-budget" className="form-control" type="number" inputMode="decimal" min="0" max={MAX_BUDGET} step=".01" value={settings.budget} onChange={update('budget')} placeholder="50000" required />
        </div>
      </div>
      <fieldset className="mt-3">
        <legend className="h5">Who are you travelling with?</legend>
        <label className="form-check"><input className="form-check-input" type="radio" name="travel-mode" value="private"
          checked={(settings.travelMode ?? 'private') === 'private'} onChange={update('travelMode')} /> Solo, family or friends</label>
        <label className="form-check"><input className="form-check-input" type="radio" name="travel-mode" value="match"
          checked={settings.travelMode === 'match'} onChange={update('travelMode')} /> Find a travel companion and discuss shared costs</label>
      </fieldset>
      <div className="planner-preferences">
        <p className="form-label" id="trip-preferences-label">Interests <span className="planner-optional">optional</span></p>
        <div className="planner-chips" role="group" aria-labelledby="trip-preferences-label">
          {categories.map((category) => {
            const selected = settings.preferences.includes(category)
            return (
              <button key={category} className="planner-chip" type="button" aria-pressed={selected} onClick={() => togglePreference(category)}>
                {selected && <Check size={13} />} {category}
              </button>
            )
          })}
        </div>
      </div>
      <div className="planner-form-actions flex-wrap">
        <button className="btn btn-primary" type="submit" value="generate">
          <Sparkles size={17} /> {pending === 'generate' ? 'Generating…' : 'Generate itinerary'}
        </button>
        <button className="btn btn-outline-primary" type="submit" value="save">
          {pending === 'save' ? 'Saving…' : 'Save trip'}
        </button>
        {settings.travelMode === 'match' && <button className="btn btn-outline-primary" type="submit" value="search">
          {pending === 'search' ? 'Searching…' : 'Find matching travellers'}
        </button>}
        {duration > 0 && <span>{duration} {duration === 1 ? 'day' : 'days'}</span>}
        {trip && <a className="planner-budget-link" href="#trip-budget-summary">Estimated expenses <ChevronRight size={14} /></a>}
      </div>
      {settings.travelMode === 'match' && <div className="border-top pt-3 mt-3">
        <p className="planner-form-hint mb-2">Search to see other travellers. Publish a listing to let them discover your display name and travel plans. You can do either without saving a trip.</p>
        <button className="btn btn-outline-primary" type="submit" value="publish">
          {pending === 'publish' ? 'Publishing…' : listing && !listing.withdrawnAt ? 'Update my travel listing' : 'Publish my travel listing'}
        </button>
      </div>}
      {trip && <p className="planner-form-hint">Generating again replaces the current activities and expense estimates.</p>}
      {feedback && <p className={feedback.error ? 'planner-error planner-error-block' : 'planner-success mt-3 mb-0'}
        role={feedback.error ? 'alert' : 'status'}>{feedback.message}</p>}
    </fieldset>
  )
}

function ItineraryDay({ day, index, days, destination, editActivity, moveActivity, removeActivity, addActivity }) {
  return (
    <article className="surface planner-day">
      <div className="planner-day-heading">
        <div>
          <span className="planner-day-number">Day {index + 1}</span>
          <h3>{dayFormat.format(new Date(day.date + 'T00:00:00Z'))}</h3>
        </div>
        <button type="button" className="btn btn-outline-primary planner-add" onClick={() => addActivity(index)} disabled={day.activities.length >= MAX_DAY_ACTIVITIES}>
          <Plus size={16} /> Add activity
        </button>
      </div>
      <div className="planner-activities">
        {day.activities.length === 0 && <p className="planner-no-activities">No activities scheduled.</p>}
        {day.activities.map((activity, activityIndex) => {
          const inputId = 'trip-activity-' + activity.key
          const activityLabel = (activityIndex + 1) + ' on day ' + (index + 1)
          const update = (field) => (event) => editActivity(index, activity.key, field, event.target.value)
          return (
            <div className="planner-activity" key={activity.key}>
              <div className="planner-activity-name">
                <label className="form-label" htmlFor={inputId + '-name'}>Activity <span className="visually-hidden">{activityLabel}</span></label>
                <input id={inputId + '-name'} className="form-control" value={activity.name} placeholder="e.g. Visit the old town" maxLength={100} onChange={update('name')} required pattern=".*\S.*" />
                {activity.name.trim() && <a className="planner-form-hint" href={mapSearch(activity.name + ', ' + destination, activity.location, activity.googlePlaceId)} target="_blank" rel="noreferrer">View in Google Maps</a>}
                {activity.aiSuggested && <small className="d-block text-secondary">AI suggestion. Verify on Google Maps.</small>}
                {activity.attributions?.map(item => <small className="d-block" key={item.provider}>{item.provider}</small>)}
              </div>
              <div>
                <label className="form-label" htmlFor={inputId + '-category'}>Category <span className="visually-hidden">for activity {activityLabel}</span></label>
                <SelectMenu id={inputId + '-category'} value={activity.category}
                  options={[{ value: '', label: 'Any' }, ...categories.map(value => ({ value, label: value }))]}
                  onChange={value => editActivity(index, activity.key, 'category', value)} />
              </div>
              <div>
                <label className="form-label" htmlFor={inputId + '-time'}>Time <span className="visually-hidden">for activity {activityLabel}</span></label>
                <input id={inputId + '-time'} className="form-control" type="time" value={activity.time} onChange={update('time')} />
              </div>
              <div>
                <label className="form-label" htmlFor={inputId + '-cost'}>Cost <span className="planner-optional">PKR</span><span className="visually-hidden"> for activity {activityLabel}</span></label>
                <input id={inputId + '-cost'} className="form-control" type="number" inputMode="decimal" min="0" max={MAX_TRIP_COST} step=".01" value={activity.cost} onChange={update('cost')} />
              </div>
              {days.length > 1 && (
                <div>
                  <label className="form-label" htmlFor={inputId + '-day'}>Day <span className="visually-hidden">for activity {activityLabel}</span></label>
                  <SelectMenu id={inputId + '-day'} value={index}
                    options={days.map((otherDay, number) => ({
                      value: number, label: String(number + 1), disabled: number !== index && otherDay.activities.length >= MAX_DAY_ACTIVITIES
                    }))} onChange={number => { if (number !== index) moveActivity(index, number, activity) }} />
                </div>
              )}
              <button className="planner-icon-button planner-remove" type="button" aria-label={'Remove activity ' + activityLabel} onClick={() => removeActivity(index, activity.key)}>
                <Trash2 size={17} />
              </button>
            </div>
          )
        })}
      </div>
    </article>
  )
}

function TripBudget({ trip, totals, budget, updateCost, pending, editing }) {
  const overBudget = totals.remaining < 0
  const percentage = budget > 0 ? Math.min(100, Math.round(totals.total / budget * 100)) : totals.total > 0 ? 100 : 0
  return (
    <fieldset className="surface planner-panel planner-budget" id="trip-budget-summary" disabled={Boolean(pending) || !trip}>
      <legend className="planner-heading"><Wallet size={20} /> Estimated expenses</legend>
      <div className={'planner-balance' + (overBudget ? ' planner-balance-over' : '')} aria-live="polite">
        <span>{overBudget ? 'Over budget' : 'Remaining budget'}</span>
        <strong>{money(Math.abs(totals.remaining))}</strong>
        <div className="planner-meter" role="progressbar" aria-label="Budget spent" aria-valuemin="0" aria-valuemax="100" aria-valuenow={percentage}>
          <div style={{ width: percentage + '%' }} />
        </div>
        <span className="planner-meter-caption">{money(totals.total)} of {money(budget)}</span>
      </div>
      <div className="planner-expenses">
        {expenseFields.map(([key, label]) => (
          <div className="planner-expense" key={key}>
            <label htmlFor={'expense-' + key}>{label}</label>
            <div className="input-group input-group-sm">
              <span className="input-group-text">PKR</span>
              <input
                id={'expense-' + key}
                className="form-control"
                inputMode="decimal"
                type="number"
                min="0"
                max={MAX_TRIP_COST}
                step=".01"
                value={trip?.costs[key] ?? 0}
                onChange={(event) => updateCost(key, event.target.value)}
              />
            </div>
          </div>
        ))}
        <div className="planner-expense"><span>Activities</span><span>{money(totals.activities)}</span></div>
      </div>
      <div className="planner-estimated-total"><span>Total estimate</span><strong>{money(totals.total)}</strong></div>
      {editing && <Link className="planner-trips-link" to="/trips">Back to my trips <ChevronRight size={14} /></Link>}
    </fieldset>
  )
}

function TripEditor({ id, destinationId, initialPlace, initialStyle, initialPlaceId, initialTravelMode, user }) {
  const { armSound, showNotice } = useNotice()

  function openBooking(kind) {
    const flight = kind === 'flight'
    const url = new URL(flight ? 'https://www.google.com/travel/flights' : 'https://www.booking.com/searchresults.html')
    if (flight) url.searchParams.set('q', 'Flights to ' + trip.destinationName)
    else {
      url.searchParams.set('ss', trip.destinationName)
      url.searchParams.set('group_adults', String(trip.travelers))
      if (trip.startDate >= new Date().toISOString().slice(0, 10)) {
        url.searchParams.set('checkin', trip.startDate)
        if (trip.endDate > trip.startDate) url.searchParams.set('checkout', trip.endDate)
      }
    }
    showNotice({
      title: flight ? 'Find flights' : 'Find accommodation on Booking.com',
      message: 'Search options for ' + trip.destinationName + '. ' + (flight
        ? 'The booking provider handles reservations and payment.'
        : 'Check availability, reservation terms, and prices on Booking.com before booking.'),
      href: url.href,
    })
  }

  const location = useLocation()
  const navigate = useNavigate()
  const draftKey = 'tripcraft:draft:' + (destinationId || initialPlace)
  const [draft] = useState(() => id ? null : readDraft(draftKey))
  const [trip, setTrip] = useState(draft?.trip ?? null)
  const [settings, setSettings] = useState(() => draft?.settings ?? {
    ...settingsFrom(null, destinationId, initialPlace), placeId: initialPlaceId, travelMode: initialTravelMode,
    preferences: categories.includes(initialStyle) ? [initialStyle] : []
  })
  const [destinations, setDestinations] = useState(null)
  const [itineraryNote, setItineraryNote] = useState('')
  const [aiTip, setAiTip] = useState('')
  const [tripError, setTripError] = useState('')
  const [feedback, setFeedback] = useState(null)
  const [pending, setPending] = useState('')
  const [listing, setListing] = useState(null)
  const [matchingResult, setMatchingResult] = useState(null)
  const settingsFields = useRef(null)
  const adviceRequest = useRef(null)
  const tripSaved = useRef(location.state?.tripSaved)
  const savedTravelMode = useRef(location.state?.travelMode)
  useEffect(() => () => adviceRequest.current?.abort(), [])

  useEffect(() => {
    let active = true
    api('/destinations')
      .then(({ destinations: list }) => { if (active) setDestinations(list) })
      .catch(() => {})
    return () => { active = false }
  }, [])

  useEffect(() => {
    const destination = destinations?.find(item => item._id === settings.destinationId)
    if (!destination) return
    const city = settings.destinationCity || destination.name
    const country = settings.destinationCountryCode || catalogueCountry(destination)
    if (city === settings.destinationCity && country === settings.destinationCountryCode) return
    setSettings(current => ({
      ...current, destinationName: current.destinationName || destination.name,
      destinationCity: city, destinationCountryCode: country,
    }))
  }, [destinations, settings.destinationId, settings.destinationCity, settings.destinationCountryCode])

  useEffect(() => {
    if (!user) return
    const controller = new AbortController()
    api('/companions/listing', { signal: controller.signal })
      .then(data => { if (!controller.signal.aborted) setListing(current => current ?? data.listing) })
      .catch(() => {})
    return () => controller.abort()
  }, [user?._id])

  useEffect(() => {
    if (!id) return undefined
    let active = true
    api('/trips/' + id)
      .then(({ trip: savedTrip }) => {
        if (!active) return
        const saved = settingsFrom(savedTrip)
        setSettings({ ...saved, travelMode: savedTravelMode.current || saved.travelMode })
        setTrip(forEditor(savedTrip))
        if (tripSaved.current) setFeedback({ message: 'Trip saved.' })
      })
      .catch((error) => { if (active) setTripError(error.message) })
    return () => { active = false }
  }, [id])

  const dates = plannerDates(settings)
  const days = dates.length && trip
    ? dates.map((date, index) => ({ date, activities: trip.days[index]?.activities ?? [] }))
    : trip?.days ?? []
  const budget = Number(settings.budget)
  const totals = budgetTotals(trip?.costs ?? {}, days, budget)

  function changeDays(change) {
    setTrip((current) => ({ ...current, days: [...change(days), ...current.days.slice(days.length)] }))
    setFeedback(null)
  }

  function editDay(index, change) {
    changeDays((current) => current.map((day, number) => number === index ? { ...day, activities: change(day.activities) } : day))
  }

  function editActivity(index, key, field, value) {
    editDay(index, (activities) => activities.map((activity) => activity.key === key
      ? { ...activity, [field]: value, ...(field === 'name' && { location: undefined, googlePlaceId: undefined, attributions: undefined, aiSuggested: undefined }) }
      : activity))
  }

  function moveActivity(from, to, activity) {
    changeDays((current) => current.map((day, index) => {
      if (index === from) return { ...day, activities: day.activities.filter((item) => item.key !== activity.key) }
      if (index === to) return { ...day, activities: [...day.activities, activity] }
      return day
    }))
  }

  async function optimizeItinerary() {
    if (!trip || pending) return;
    setPending('optimize'); setFeedback(null);
    try {
      const { days: optimized, suggestions, note } = await api('/features/optimize', { method: 'POST', body: { days, destinationId: settings.destinationId || null } });
      setTrip(current => ({ ...current, days: optimized }));
      setFeedback({ message: suggestions.length ? suggestions.map(item => item.message).join(' ') : 'No clear route improvement was found for the currently mapped stops. ' + note });
    } catch (error) { setFeedback({ error: true, message: error.message }); }
    finally { setPending(''); }
  }

  function signInForDraft(draftTrip = trip) {
    try {
      sessionStorage.setItem(draftKey, JSON.stringify({ settings, trip: draftTrip }))
      navigate('/login?next=' + encodeURIComponent(location.pathname + location.search))
    } catch {
      setFeedback({ error: true, message: 'Enable session storage to keep this draft while signing in.' })
    }
  }

  async function search(plan, refresh = false) {
    const { matches } = await api('/companions/search', { method: 'POST', body: plan })
    setMatchingResult(current => !refresh || current?.plan === plan ? { matches, plan } : current)
  }

  async function withdraw(legacy = false) {
    if (pending) return
    setPending('withdraw')
    setFeedback(null)
    try {
      if (legacy) {
        const { trip: saved } = await api('/trips/' + id + '/withdraw', { method: 'PATCH' })
        setTrip(current => ({ ...current, travelMode: saved.travelMode }))
      } else {
        const data = await api('/companions/listing', { method: 'DELETE' })
        setListing(data.listing)
      }
      setFeedback({ message: 'Your travel listing was withdrawn.' })
    } catch (error) {
      setFeedback({ error: true, message: error.message })
    } finally {
      setPending('')
    }
  }

  function editListing() {
    if (!listing) return
    const { destinationCountryCode, destinationCity, startDate, endDate, travelers, budget, preferences } = listing
    setSettings(current => ({
      ...current, destinationCountryCode, destinationCity, startDate, endDate, travelers, budget, preferences,
      destinationId: '', destinationName: '', countryQuery: undefined, placeId: '', travelMode: 'match',
    }))
    setMatchingResult(null)
    setFeedback({ message: 'Your listing details are loaded. Make changes and choose Update my travel listing to publish them.' })
    document.getElementById('trip-country')?.focus()
  }

  async function submit(event) {
    event.preventDefault()
    const action = event.nativeEvent.submitter?.value || 'generate'
    const save = action === 'save'
    if (pending) return
    if (settings.countryQuery !== undefined || !settings.destinationCountryCode) {
      setFeedback({ error: true, message: 'Choose a destination country from the suggestions.' })
      return
    }
    const invalid = save
      ? !event.currentTarget.reportValidity()
      : [...settingsFields.current.querySelectorAll('input, select')].some((field) => !field.reportValidity())
    if (invalid) return
    if (!normalizePlaceName(settings.destinationCity)) {
      setFeedback({ error: true, message: 'Enter a destination city.' })
      return
    }
    if (!dates.length) {
      setFeedback({ error: true, message: 'Choose a trip between 1 and ' + MAX_TRIP_DAYS + ' days.' })
      return
    }
    setFeedback(null)
    if (action === 'search') setMatchingResult(null)
    const country = countryName(settings.destinationCountryCode)
    const enteredCity = settings.destinationCity.trim()
    const city = settings.destinationCountryCode === 'US' && visitedCityKey('US', enteredCity) === 'new york city'
      ? 'New York City' : enteredCity
    const label = settings.placeId && settings.destinationName.length <= 100 ? settings.destinationName
      : city.slice(0, 98 - country.length) + ', ' + country
    const plan = {
      destinationCountryCode: settings.destinationCountryCode, destinationCity: city,
      startDate: settings.startDate, endDate: settings.endDate,
      preferences: settings.preferences, travelers: Number(settings.travelers), budget,
    }
    if (action === 'search' || action === 'publish') {
      if (!user) { signInForDraft(); return }
      setPending(action)
      try {
        if (action === 'search') await search(plan)
        else {
          const data = await api('/companions/listing', { method: 'PUT', body: plan })
          setListing(data.listing)
          setFeedback({ message: 'Your travel listing is published.' })
        }
      } catch (error) {
        setFeedback({ error: true, message: error.message })
      } finally {
        setPending('')
      }
      return
    }
    const request = {
      ...plan, title: settings.title.trim(), destinationName: label,
      destinationId: settings.destinationId || null, placeId: settings.placeId || undefined,
    }
    if (save) {
      const costs = Object.fromEntries(expenseFields.map(([field]) => [field, Number(trip?.costs[field] ?? 0)]))
      const savedDays = trip ? days : dates.map(date => ({ date, activities: [] }))
      const schedule = savedDays.map((day) => ({
        date: day.date,
        activities: day.activities.map(({ name, category, cost, time, location, googlePlaceId, aiSuggested }) =>
          ({ name: name.trim(), category, cost: Number(cost), time, location, googlePlaceId, aiSuggested }))
      }))
      const body = { ...request, costs, days: schedule }
      if (!user) { signInForDraft({ ...trip, ...body }); return }
      armSound()
      setPending(action)
      try {
        const { trip: saved } = await api(id ? '/trips/' + id : '/trips', { method: id ? 'PUT' : 'POST', body })
        showNotice({
          title: id ? 'Trip updated' : 'Trip saved',
          message: 'Your itinerary is available in My Trips.',
        })
        if (id) {
          setTrip(forEditor(saved))
          setSettings({ ...settingsFrom(saved), travelMode: settings.travelMode })
          setFeedback({ message: 'Changes saved.' })
        } else {
          try { sessionStorage.removeItem(draftKey) } catch {}
          navigate('/planner/' + saved._id, { replace: true, state: { tripSaved: true, travelMode: settings.travelMode } })
        }
      } catch (error) {
        setFeedback({ error: true, message: error.message })
      } finally {
        setPending('')
      }
      return
    }

    setPending(action)
    adviceRequest.current?.abort()
    setAiTip('')
    try {
      const { trip: generated, note, aiPlanned } = await api('/trips/generate', { method: 'POST', body: request })
      setItineraryNote((aiPlanned ? 'Pacing personalized by Cloudflare Workers AI. ' : '') + (note ?? ''))
      setTrip(forEditor(generated))
      setSettings(current => ({ ...current, ...plan, title: generated.title }))
      const advice = new AbortController()
      adviceRequest.current = advice
      api('/trips/advice', { method: 'POST', body: generated, signal: advice.signal })
        .then(({ tip }) => { if (!advice.signal.aborted) setAiTip(tip) })
        .catch(() => {})
    } catch (error) {
      setFeedback({ action, error: true, message: error.message })
    } finally {
      setPending('')
    }
  }

  return (
    <section className="site-container page-section planner-page">
      <header className="planner-intro">
        <span className="eyebrow">{id ? 'My trips' : 'Itinerary planner'}</span>
        <h1>{id ? 'Edit your trip' : 'Plan a trip'}</h1>
        <p>{id ? 'Fine-tune the schedule and update your travel expenses.' : 'Build a day-by-day itinerary around your interests and budget.'}</p>
      </header>
      {tripError ? (
        <div className="surface planner-empty">
          <p className="planner-error" role="alert">{tripError}</p>
          <Link className="btn btn-outline-primary" to="/trips">Back to my trips</Link>
        </div>
      ) : id && !trip ? (
        <p className="planner-loading" role="status">Loading your trip…</p>
      ) : (
        <form className="planner-grid" noValidate onSubmit={submit}>
          <div className="planner-content">
            <div ref={settingsFields}>
              <TripSettings
                settings={settings}
                setSettings={(next) => { setSettings(next); setFeedback(null); setMatchingResult(null) }}
                destinations={destinations}
                trip={trip}
                duration={dates.length}
                pending={pending}
                feedback={feedback}
                listing={listing}
              />
            </div>
            {(listing || (id && trip?.travelMode === 'match' && !trip.completedAt)) && <section className="surface p-3 mb-3">
              <h2 className="h5">My travel listing</h2>
              {listing ? <div className="d-flex flex-wrap align-items-center gap-2">
                <span>{listing.destinationCity}, {countryName(listing.destinationCountryCode)} · {listing.startDate} to {listing.endDate}
                  {listing.withdrawnAt ? ' · Withdrawn' : listing.endDate < new Date().toISOString().slice(0, 10) ? ' · Expired' : ' · Published'}</span>
                <button className="btn btn-sm btn-outline-primary" type="button" disabled={Boolean(pending)} onClick={editListing}>Edit my listing</button>
                {!listing.withdrawnAt && <button className="btn btn-sm btn-outline-danger" type="button"
                  disabled={Boolean(pending)} onClick={() => withdraw()}>Withdraw listing</button>}
              </div> : <button type="button" className="btn btn-sm btn-outline-danger" disabled={Boolean(pending)}
                onClick={() => withdraw(true)}>Withdraw earlier saved-trip listing</button>}
            </section>}
            {settings.travelMode === 'match' && <CompanionMatches result={matchingResult} refresh={() => {
              if (matchingResult) search(matchingResult.plan, true).catch(error => setFeedback({ error: true, message: error.message }))
            }} />}
            <fieldset className="planner-itinerary" disabled={Boolean(pending)}>
              <legend className="planner-heading"><CalendarDays size={21} /> Daily itinerary</legend>
              {trip && <button type="button" className="btn btn-outline-primary btn-sm mb-3" onClick={optimizeItinerary} disabled={Boolean(pending)}>{pending === 'optimize' ? 'Optimizing…' : 'Optimize routes & costs'}</button>}
              {itineraryNote && <p className="planner-form-hint" role="status">{itineraryNote}</p>}
              {aiTip && <p className="recommendation-tip"><Sparkles size={17} aria-hidden="true" /> <span><strong>AI trip tip</strong> {aiTip}</span></p>}
              {trip ? days.map((day, index) => (
                <ItineraryDay
                  key={day.date}
                  day={day}
                  index={index}
                  days={days}
                  destination={trip.destinationName}
                  editActivity={editActivity}
                  moveActivity={moveActivity}
                  removeActivity={(number, key) => editDay(number, (activities) => activities.filter((activity) => activity.key !== key))}
                  addActivity={(number) => editDay(number, (activities) => [...activities, makeActivity()])}
                />
              )) : (
                <div className="surface planner-empty planner-itinerary-empty">
                  <div className="planner-empty-icon"><ListPlus size={23} /></div>
                  <p>Your daily schedule will appear here after you generate an itinerary.</p>
                </div>
              )}
            </fieldset>
            {trip && <section className="surface p-3 p-md-4 mb-3" aria-labelledby="trip-booking-title">
              <h2 id="trip-booking-title" className="h4">Booking options</h2>
              <div className="d-flex flex-wrap gap-2">
                <button type="button" className="btn btn-outline-primary" onClick={() => openBooking('flight')}>Find flights</button>
                <button type="button" className="btn btn-outline-primary" onClick={() => openBooking('stay')}>Find stays on Booking.com</button>
              </div>
            </section>}
            {trip && <PlacesMap key={trip.destinationName} destination={trip.destinationName}
              stops={days.flatMap((day, index) => day.activities.map(activity => ({ ...activity, id: activity.key, day: String(index + 1) })))} />}
          </div>
          <TripBudget
            trip={trip}
            totals={totals}
            budget={budget}
            updateCost={(field, value) => {
              setTrip({ ...trip, costs: { ...trip.costs, [field]: value } })
              setFeedback(null)
            }}
            pending={pending}
            editing={Boolean(id)}
          />
        </form>
      )}
      <div className="mt-4"><TravelWallet key={user?._id ?? 'guest'} user={user} /></div>
    </section>
  )
}

export default function Planner({ user }) {
  const { id } = useParams()
  const location = useLocation()
  const [params] = useSearchParams()
  const destinationId = params.get('destination') ?? ''
  const initialPlace = params.get('place')?.slice(0, 100) ?? ''
  const initialStyle = params.get('style') ?? ''
  const initialPlaceId = params.get('placeId') ?? ''

  if (id && !user) {
    return (
      <section className="site-container page-section planner-page">
        <SignInPrompt next={location.pathname + location.search} />
      </section>
    )
  }

  return <TripEditor key={id ?? 'new:' + params.toString()} id={id} destinationId={destinationId}
    initialPlace={initialPlace} initialStyle={initialStyle} initialPlaceId={initialPlaceId}
    initialTravelMode={params.get('companions') === '1' ? 'match' : 'private'} user={user} />
}
