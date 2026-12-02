import FeedbackAdmin from './FeedbackAdmin.jsx'
import { useEffect, useRef, useState } from 'react'
import { Image, Pencil, Plus, Trash2, X } from 'lucide-react'
import { api, categories, money } from './utils.js'
import './account.css'

const rates = [
  { field: 'accommodation', label: 'Accommodation per room per night' },
  { field: 'food', label: 'Food per person per day' },
  { field: 'transportation', label: 'Transport per person per day' },
]

const emptyDestination = {
  name: '',
  region: '',
  description: '',
  image: '',
  categories: [],
  accommodation: '',
  food: '',
  transportation: '',
  activities: [],
}

function Dialog({ title, close, busy, children }) {
  const dialog = useRef(null)

  useEffect(() => {
    const node = dialog.current
    node.showModal()
    return () => node.close()
  }, [])

  function cancel(event) {
    event.preventDefault()
    if (!busy) close()
  }

  return (
    <dialog ref={dialog} className="tripcraft-dialog" aria-labelledby="destination-dialog-title" onCancel={cancel}>
      <div className="modal-content">
        <div className="modal-header">
          <h2 className="modal-title" id="destination-dialog-title">{title}</h2>
          <button className="admin-icon" type="button" onClick={close} aria-label="Close dialog" disabled={busy}>
            <X size={20} />
          </button>
        </div>
        {children}
      </div>
    </dialog>
  )
}

function validImage(value) {
  if (!value || (/^\/images\/[a-z\d._/-]+$/i.test(value) && !value.includes('..'))) return true
  if (!value.startsWith('https://')) return false
  try {
    const url = new URL(value)
    return !url.username && !url.password
  } catch {
    return false
  }
}

function RateInput({ id, label, value, onChange }) {
  return (
    <div>
      <label className="form-label" htmlFor={id}>{label}</label>
      <div className="input-group">
        <span className="input-group-text">PKR</span>
        <input className="form-control" id={id} type="number" min="0" max="1000000" step="0.01" value={value} onChange={onChange} required />
      </div>
    </div>
  )
}

function DestinationForm({ destination, close, onSave }) {
  const [draft, setDraft] = useState(destination || emptyDestination)
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)

  function change(field, value) {
    setDraft(current => ({ ...current, [field]: value }))
  }

  function toggleCategory(category) {
    setDraft(current => ({
      ...current,
      categories: current.categories.includes(category)
        ? current.categories.filter(item => item !== category)
        : [...current.categories, category],
    }))
  }

  function editActivity(index, field, value) {
    setDraft(current => ({
      ...current,
      activities: current.activities.map((activity, position) => position === index ? { ...activity, [field]: value } : activity),
    }))
  }

  async function submit(event) {
    event.preventDefault()
    setMessage('')
    const body = {
      name: draft.name.trim(),
      region: draft.region.trim(),
      description: draft.description.trim(),
      image: (draft.image || '').trim(),
      categories: draft.categories,
      accommodation: Number(draft.accommodation),
      food: Number(draft.food),
      transportation: Number(draft.transportation),
      activities: draft.activities.map(activity => ({ name: activity.name.trim(), category: activity.category, cost: Number(activity.cost) })),
    }

    if (!body.name || !body.region || !body.description) {
      setMessage('Enter a name, region, and description for this destination.')
      return
    }
    if (!body.categories.length) {
      setMessage('Choose at least one category.')
      event.currentTarget.querySelector('[name="destinationCategories"]')?.focus()
      return
    }
    if (!validImage(body.image)) {
      setMessage('Enter an HTTPS image URL or a local path starting with /images/.')
      event.currentTarget.elements.image?.focus()
      return
    }
    if (body.activities.some(activity => !activity.name)) {
      setMessage('Give each activity a name.')
      return
    }

    setBusy(true)
    try {
      const path = destination ? `/destinations/${destination._id}` : '/destinations'
      const result = await api(path, { method: destination ? 'PUT' : 'POST', body })
      onSave(result.destination)
    } catch (error) {
      setMessage(error.message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <Dialog title={destination ? 'Edit destination' : 'Add destination'} close={close} busy={busy}>
      <form className="destination-form" onSubmit={submit}>
        <div className="modal-body">
          <div className="row g-3">
            <div className="col-sm-6">
              <label className="form-label" htmlFor="destination-name">Destination name</label>
              <input className="form-control" id="destination-name" value={draft.name} onChange={event => change('name', event.target.value)} maxLength={100} required />
            </div>
            <div className="col-sm-6">
              <label className="form-label" htmlFor="destination-region">Region</label>
              <input className="form-control" id="destination-region" value={draft.region} onChange={event => change('region', event.target.value)} maxLength={100} required />
            </div>
            <div className="col-12">
              <label className="form-label" htmlFor="destination-description">Description</label>
              <textarea className="form-control" id="destination-description" value={draft.description} onChange={event => change('description', event.target.value)} rows={3} maxLength={1000} required />
            </div>
            <div className="col-12">
              <label className="form-label" htmlFor="destination-image">Image URL <span className="text-body-secondary">(optional)</span></label>
              <input className="form-control" id="destination-image" name="image" value={draft.image || ''} onChange={event => change('image', event.target.value)} maxLength={500} aria-describedby="destination-image-hint" />
              <div className="form-text" id="destination-image-hint">Use an HTTPS URL or a path starting with /images/.</div>
            </div>
          </div>

          <fieldset className="destination-group">
            <legend>Categories</legend>
            <div className="destination-category-options">
              {categories.map(category => (
                <label className="form-check" key={category}>
                  <input className="form-check-input" name="destinationCategories" type="checkbox" checked={draft.categories.includes(category)} onChange={() => toggleCategory(category)} />
                  <span className="form-check-label">{category}</span>
                </label>
              ))}
            </div>
          </fieldset>

          <fieldset className="destination-group">
            <legend>Estimated rates</legend>
            <div className="row g-3 align-items-end">
              {rates.map(({ field, label }) => (
                <div className="col-sm-4" key={field}>
                  <RateInput id={`destination-${field}`} label={label} value={draft[field]} onChange={event => change(field, event.target.value)} />
                </div>
              ))}
            </div>
          </fieldset>

          <fieldset className="destination-group">
            <legend>Activities</legend>
            <div className="destination-activity-list">
              {draft.activities.map((activity, index) => (
                <div className="destination-activity" key={index}>
                  <div>
                    <label className="form-label" htmlFor={`activity-name-${index}`}>Activity name</label>
                    <input className="form-control" id={`activity-name-${index}`} value={activity.name} onChange={event => editActivity(index, 'name', event.target.value)} maxLength={100} required />
                  </div>
                  <div>
                    <label className="form-label" htmlFor={`activity-category-${index}`}>Category</label>
                    <select className="form-select" id={`activity-category-${index}`} value={activity.category} onChange={event => editActivity(index, 'category', event.target.value)} required>
                      {categories.map(category => <option key={category}>{category}</option>)}
                    </select>
                  </div>
                  <RateInput id={`activity-cost-${index}`} label="Cost per person" value={activity.cost} onChange={event => editActivity(index, 'cost', event.target.value)} />
                  <button className="admin-icon admin-icon-danger" type="button" aria-label={`Remove activity ${index + 1}`} onClick={() => setDraft(current => ({ ...current, activities: current.activities.filter((_, position) => position !== index) }))}>
                    <Trash2 size={17} />
                  </button>
                </div>
              ))}
            </div>
            <button className="btn btn-outline-primary btn-sm destination-add-activity" type="button" onClick={() => setDraft(current => ({ ...current, activities: [...current.activities, { name: '', category: categories[0], cost: '' }] }))} disabled={draft.activities.length >= 40}>
              <Plus size={16} aria-hidden="true" /> Add activity
            </button>
          </fieldset>
        </div>

        <div className="modal-footer">
          {message && <div className="alert alert-danger destination-form-error" role="alert">{message}</div>}
          <button type="button" className="btn btn-outline-primary" onClick={close} disabled={busy}>Cancel</button>
          <button type="submit" className="btn btn-primary" disabled={busy}>{busy ? 'Saving…' : 'Save destination'}</button>
        </div>
      </form>
    </Dialog>
  )
}

function DeleteDialog({ destination, close, onDelete }) {
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)

  async function remove() {
    setMessage('')
    setBusy(true)
    try {
      await api(`/destinations/${destination._id}`, { method: 'DELETE' })
      onDelete(destination)
    } catch (error) {
      setMessage(error.message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <Dialog title="Delete destination?" close={close} busy={busy}>
      <div className="modal-body">
        <p className="mb-0"><strong>{destination.name}</strong> will be removed from destination search.</p>
        {message && <div className="alert alert-danger mt-3 mb-0" role="alert">{message}</div>}
      </div>
      <div className="modal-footer">
        <button type="button" className="btn btn-outline-primary" onClick={close} disabled={busy}>Cancel</button>
        <button type="button" className="btn btn-danger" onClick={remove} disabled={busy}>{busy ? 'Deleting…' : 'Delete destination'}</button>
      </div>
    </Dialog>
  )
}

function DestinationImage({ src }) {
  const [failed, setFailed] = useState(false)
  return (
    <div className="admin-destination-image" aria-hidden="true">
      {src && !failed ? <img src={src} alt="" loading="lazy" onError={() => setFailed(true)} /> : <Image size={19} />}
    </div>
  )
}

export default function Admin({ user }) {
  const [destinations, setDestinations] = useState([])
  const [status, setStatus] = useState({ loading: true, error: '' })
  const [attempt, setAttempt] = useState(0)
  const [dialog, setDialog] = useState(null)
  const [notice, setNotice] = useState('')
  const allowed = user?.role === 'admin'

  useEffect(() => {
    if (!allowed) return
    let active = true
    api('/destinations').then(result => {
      if (active) {
        setDestinations(result.destinations)
        setStatus({ loading: false, error: '' })
      }
    }).catch(error => {
      if (active) setStatus({ loading: false, error: error.message })
    })
    return () => { active = false }
  }, [allowed, attempt])

  if (!allowed) return null

  function open(mode, destination) {
    setNotice('')
    setDialog({ mode, destination })
  }

  function save(destination) {
    setDestinations(current => [...current.filter(item => item._id !== destination._id), destination])
    setNotice(dialog.destination ? `${destination.name} was updated.` : `${destination.name} was added.`)
    setDialog(null)
  }

  function remove(destination) {
    setDestinations(current => current.filter(item => item._id !== destination._id))
    setNotice(`${destination.name} was deleted.`)
    setDialog(null)
  }

  function retry() {
    setStatus({ loading: true, error: '' })
    setAttempt(current => current + 1)
  }

  const sorted = [...destinations].sort((a, b) => a.name.localeCompare(b.name))

  return (
    <section className="site-container page-section admin-page" aria-labelledby="admin-heading">
      <div className="admin-header">
        <div>
          <p className="eyebrow">Administration</p>
          <h1 id="admin-heading">Manage destinations</h1>
          <a href="#feedback-analytics">Feedback analytics and support</a>
        </div>
        <button className="btn btn-primary" type="button" onClick={() => open('add')} disabled={status.loading || Boolean(status.error)}>
          <Plus size={19} aria-hidden="true" /> Add destination
        </button>
      </div>

      {notice && <div className="alert alert-success" role="status">{notice}</div>}
      {status.error && (
        <div className="alert alert-danger admin-load-error" role="alert">
          <span>{status.error}</span>
          <button className="btn btn-sm btn-outline-primary" type="button" onClick={retry}>Try again</button>
        </div>
      )}

      {!status.error && <div className="surface admin-table-wrap" aria-busy={status.loading}>
        {status.loading ? <p className="admin-table-message" role="status">Loading destinations…</p> : sorted.length ? (
          <table className="table align-middle admin-table" aria-label="Destinations">
            <thead>
              <tr>
                <th scope="col">Destination</th>
                <th scope="col" className="admin-category-column">Categories</th>
                <th scope="col" className="admin-cost-column">Est. daily cost</th>
                <th scope="col" className="text-end">Actions</th>
              </tr>
            </thead>
            <tbody>
              {sorted.map(destination => (
                <tr key={destination._id}>
                  <th scope="row">
                    <div className="admin-destination-name">
                      <DestinationImage key={destination.image} src={destination.image} />
                      <span>{destination.name}<small>{destination.region}</small></span>
                    </div>
                  </th>
                  <td className="admin-category-column">{destination.categories.join(', ')}</td>
                  <td className="admin-cost-column">{money(destination.estimatedCost)}</td>
                  <td>
                    <div className="admin-row-actions">
                      <button className="admin-icon" type="button" aria-label={`Edit ${destination.name}`} title="Edit destination" onClick={() => open('edit', destination)}><Pencil size={17} /></button>
                      <button className="admin-icon admin-icon-danger" type="button" aria-label={`Delete ${destination.name}`} title="Delete destination" onClick={() => open('delete', destination)}><Trash2 size={17} /></button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : <p className="admin-table-message">No destinations have been added.</p>}
      </div>}

      <FeedbackAdmin />
      {dialog?.mode === 'delete' && <DeleteDialog destination={dialog.destination} close={() => setDialog(null)} onDelete={remove} />}
      {dialog && dialog.mode !== 'delete' && <DestinationForm destination={dialog.destination} close={() => setDialog(null)} onSave={save} />}
    </section>
  )
}
