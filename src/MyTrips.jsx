import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { ArrowRight, CalendarDays, Luggage, MapPin, Plus, Trash2, Users, X } from 'lucide-react'
import { api, money } from './utils.js'
import CountrySelect from './CountrySelect.jsx'
import TravelHistory from './TravelHistory.jsx'
import { destinationCityName } from '../server/trip-destination.js'
import './planner.css'

const dateFormat = new Intl.DateTimeFormat('en-PK', {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
  timeZone: 'UTC'
})

function tripDates(trip) {
  const start = new Date(trip.startDate + 'T00:00:00Z')
  const end = new Date(trip.endDate + 'T00:00:00Z')
  return trip.startDate === trip.endDate ? dateFormat.format(start) : dateFormat.formatRange(start, end)
}

function EmptyTrips({ user }) {
  return (
    <div className="surface planner-empty saved-trips-empty">
      <div className="planner-empty-icon"><Luggage size={28} /></div>
      <h2>{user ? 'No saved trips yet' : 'Sign in to see your trips'}</h2>
      <p>{user ? 'Create an itinerary and save it here for later.' : 'Sign in to open saved itineraries and manage your plans.'}</p>
      <Link className="btn btn-primary" to={user ? '/planner' : '/login?next=%2Ftrips'}>
        {user ? 'Plan your first trip' : 'Sign in'} <ArrowRight size={17} />
      </Link>
    </div>
  )
}

function DeleteTripDialog({ trip, error, pending, close, confirm }) {
  const dialog = useRef(null)
  useEffect(() => {
    const element = dialog.current
    if (trip && !element.open) element.showModal()
    if (!trip && element.open) element.close()
  }, [trip])

  return (
    <dialog className="trip-dialog" aria-labelledby="delete-trip-title" ref={dialog} onCancel={(event) => { event.preventDefault(); if (!pending) close() }}>
      <div className="modal-content">
        <div className="modal-header">
          <h2 className="modal-title" id="delete-trip-title">Delete trip?</h2>
          <button type="button" className="planner-icon-button" aria-label="Close" onClick={close} disabled={pending}><X size={20} /></button>
        </div>
        <div className="modal-body">
          <p><strong>{trip?.title}</strong> will be removed from your saved trips.</p>
          {error && <p className="planner-error" role="alert">{error}</p>}
        </div>
        <div className="modal-footer">
          <button type="button" className="btn btn-outline-primary" onClick={close} disabled={pending} autoFocus>Cancel</button>
          <button type="button" className="btn btn-danger" onClick={confirm} disabled={pending}>{pending ? 'Deleting…' : 'Delete trip'}</button>
        </div>
      </div>
    </dialog>
  )
}

function TripTable({ trips, chooseDelete, chooseComplete }) {
  return (
    <div className="surface saved-trips-table">
      <table className="table align-middle">
        <caption className="visually-hidden">Saved travel plans</caption>
        <thead>
          <tr>
            <th scope="col">Trip</th>
            <th scope="col">Dates</th>
            <th scope="col">Travellers</th>
            <th scope="col">Budget</th>
            <th scope="col"><span className="visually-hidden">Actions</span></th>
          </tr>
        </thead>
        <tbody>
          {trips.map((trip) => (
            <tr key={trip._id}>
              <th scope="row" className="saved-trip-name">
                <Link to={'/planner/' + trip._id}>{trip.title}</Link>
                <span><MapPin size={13} /> {trip.destinationName}</span>
                {trip.completedAt && <span className="text-success">Completed</span>}
              </th>
              <td className="saved-trip-dates"><CalendarDays size={14} aria-hidden="true" /> {tripDates(trip)}</td>
              <td className="saved-trip-travelers"><Users size={14} aria-hidden="true" /> {trip.travelers} <span className="visually-hidden">{trip.travelers === 1 ? 'traveller' : 'travellers'}</span></td>
              <td className="saved-trip-budget"><span className="saved-trip-budget-label">Budget</span>{money(trip.budget)}</td>
              <td className="saved-trip-actions">
                <div>
                  <button type="button" className="btn btn-outline-primary" onClick={() => chooseComplete(trip)}>{trip.completedAt ? 'Edit status' : 'Mark complete'}</button>
                  <Link className="btn btn-outline-primary" to={'/planner/' + trip._id} aria-label={'Open ' + trip.title}>Open <ArrowRight size={15} /></Link>
                  <button className="planner-icon-button planner-remove" type="button" onClick={() => chooseDelete(trip)} aria-label={'Delete ' + trip.title}>
                    <Trash2 size={17} />
                  </button>
                </div>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

function SavedList({ user }) {
  const [trips, setTrips] = useState(null)
  const [historyRevision, setHistoryRevision] = useState(0)
  const [city, setCity] = useState('')
  const [completion, setCompletion] = useState(null)
  const [country, setCountry] = useState('')
  const [statusError, setStatusError] = useState('')
  const [savingStatus, setSavingStatus] = useState(false)
  const statusForm = useRef(null)

  function chooseComplete(trip) {
    setCompletion(trip)
    setCountry(trip.visitedCountryCode || trip.destinationCountryCode || '')
    setCity(trip.visitedCity || trip.destinationCity || destinationCityName(trip.destinationName, trip.destinationCountryCode))
    setStatusError('')
    requestAnimationFrame(() => statusForm.current?.focus())
  }

  async function saveStatus(completed) {
    setSavingStatus(true)
    setStatusError('')
    try {
      const { trip } = await api('/trips/' + completion._id + '/completion', {
        method: 'PATCH', body: { completed, countryCode: country, city },
      })
      setTrips(current => current.map(item => item._id === trip._id ? trip : item))
      setCompletion(null)
      setHistoryRevision(value => value + 1)
      setNotice(completed ? trip.title + ' is marked complete.' : trip.title + ' is marked as planned.')
    } catch (err) {
      setStatusError(err.message)
    } finally {
      setSavingStatus(false)
    }
  }
  const [error, setError] = useState('')
  const [deleteError, setDeleteError] = useState('')
  const [deleteTarget, setDeleteTarget] = useState(null)
  const [deleting, setDeleting] = useState(false)
  const [notice, setNotice] = useState('')
  const [refresh, setRefresh] = useState(0)

  useEffect(() => {
    if (!user) return undefined
    let active = true
    api('/trips').then(({ trips: saved }) => { if (active) setTrips(saved) })
      .catch((problem) => { if (active) setError(problem.message) })
    return () => { active = false }
  }, [user, refresh])

  async function deleteTrip() {
    const trip = deleteTarget
    setDeleting(true)
    setDeleteError('')
    try {
      await api('/trips/' + trip._id, { method: 'DELETE' })
      setTrips((current) => current.filter((item) => item._id !== trip._id))
      setDeleteTarget(null)
      setHistoryRevision(value => value + 1)
      setNotice(trip.title + ' was deleted.')
    } catch (problem) {
      setDeleteError(problem.message)
    } finally {
      setDeleting(false)
    }
  }

  if (!user) return <EmptyTrips user={user} />
  if (error) {
    return (
      <div className="surface planner-empty">
        <p className="planner-error" role="alert">{error}</p>
        <button type="button" className="btn btn-outline-primary" onClick={() => { setError(''); setRefresh(refresh + 1) }}>Try again</button>
      </div>
    )
  }
  if (!trips) return <p className="planner-loading" role="status">Loading your trips…</p>

  return (
    <>
      {notice && <p className="planner-success saved-trips-notice" role="status">{notice}</p>}
      {completion && <form className="surface p-3 p-md-4 mb-4"
        onSubmit={event => { event.preventDefault(); if (!savingStatus) saveStatus(true) }}>
        <h2 className="h4" tabIndex={-1} ref={statusForm}>{completion.title}</h2>
        <label className="form-label" htmlFor="completed-country">Which country did you visit?</label>
        <CountrySelect id="completed-country" value={country} onChange={setCountry} />
        <label className="form-label mt-2" htmlFor="completed-city">City visited (optional)</label>
        <input className="form-control" id="completed-city" value={city} maxLength={100} onChange={event => setCity(event.target.value)} />
        <div className="d-flex flex-wrap gap-2 mt-3">
          <button className="btn btn-primary" disabled={savingStatus || !country}>{savingStatus ? 'Saving?' : 'Yes, trip completed'}</button>
          {completion.completedAt && <button type="button" className="btn btn-outline-primary" disabled={savingStatus} onClick={() => saveStatus(false)}>Mark as planned</button>}
          <button type="button" className="btn btn-outline-primary" disabled={savingStatus} onClick={() => setCompletion(null)}>Cancel</button>
        </div>
        {statusError && <p className="text-danger mt-2 mb-0" role="alert">{statusError}</p>}
      </form>}
      {trips.length ? <TripTable trips={trips} chooseComplete={chooseComplete} chooseDelete={(trip) => { setDeleteError(''); setDeleteTarget(trip) }} /> : <EmptyTrips user={user} />}
      <TravelHistory revision={historyRevision} />
      <DeleteTripDialog trip={deleteTarget} error={deleteError} pending={deleting} close={() => setDeleteTarget(null)} confirm={deleteTrip} />
    </>
  )
}

export default function MyTrips({ user }) {
  return (
    <section className="site-container page-section planner-page">
      <header className="planner-intro saved-trips-intro">
        <div>
          <span className="eyebrow">Your itineraries</span>
          <h1>My trips</h1>
          <p>Pick up a saved itinerary or plan somewhere new.</p>
        </div>
        {user && <Link className="btn btn-primary" to="/planner"><Plus size={18} /> New trip</Link>}
      </header>
      <SavedList key={user?._id ?? 'guest'} user={user} />
    </section>
  )
}
