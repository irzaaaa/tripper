import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { MapPin, UsersRound } from 'lucide-react'
import CountrySelect from './CountrySelect.jsx'
import { CompanionListingCard } from './CompanionMatches.jsx'
import { api } from './utils.js'

export default function CommunityListings({ user }) {
  const [countryCode, setCountryCode] = useState('')
  const [page, setPage] = useState(1)
  const [revision, setRevision] = useState(0)
  const [result, setResult] = useState(null)
  const [error, setError] = useState('')

  useEffect(() => {
    if (!user?._id) return
    const controller = new AbortController()
    const params = new URLSearchParams({ page, ...(countryCode && { countryCode }) })
    setResult(null)
    setError('')
    api('/companions/browse?' + params, { signal: controller.signal })
      .then(data => { if (!controller.signal.aborted) setResult(data) })
      .catch(err => { if (!controller.signal.aborted) setError(err.message) })
    return () => controller.abort()
  }, [countryCode, page, revision, user?._id])

  return <section className="site-container page-section" aria-labelledby="community-heading">
    <header className="page-intro">
      <h1 id="community-heading">Find your travel crew</h1>
      <p>Browse trips shared by other travellers and ask to join one that fits your plans.</p>
      <div className="d-flex flex-wrap gap-2">
        <Link className="btn btn-primary" to="/planner?companions=1"><MapPin size={17} aria-hidden="true" /> Publish a listing</Link>
        {user && <Link className="btn btn-outline-primary" to="/account#companion-requests"><UsersRound size={17} aria-hidden="true" /> Companion requests</Link>}
      </div>
    </header>
    {user ? <>
      <div className="surface feature-panel mb-3">
        <label className="form-label" htmlFor="community-country">Filter by country</label>
        <CountrySelect id="community-country" value={countryCode} required={false} empty="All countries"
          onChange={value => { setCountryCode(value); setPage(1) }} />
      </div>
      {error && <div className="alert alert-warning" role="alert">{error}{' '}
        <button type="button" className="btn btn-link btn-sm" onClick={() => setRevision(value => value + 1)}>Try again</button>
      </div>}
      {!result && !error && <p role="status">Loading published trips…</p>}
      {result && <>
        <div className="feature-grid" aria-label="Published trips">
          {result.listings.map(listing => <CompanionListingCard key={listing.id + ":" + listing.requestStatus} match={listing}
            refresh={() => setRevision(value => value + 1)} />)}
        </div>
        {!result.listings.length && <p className="surface feature-panel">No published trips here yet. Change the country filter or publish your own trip.</p>}
        {(page > 1 || result.hasMore) && <nav aria-label="Listings pages" className="d-flex gap-2 mt-3">
          {page > 1 && <button className="btn btn-outline-primary" onClick={() => setPage(value => value - 1)}>Previous</button>}
          {result.hasMore && <button className="btn btn-outline-primary" onClick={() => setPage(value => value + 1)}>Next</button>}
        </nav>}
      </>}
    </> : <div className="surface feature-panel"><p>Sign in to browse published trips and request to join.</p>
      <Link className="btn btn-primary" to="/login?next=%2Fcommunity">Sign in</Link>
    </div>}
  </section>
}
