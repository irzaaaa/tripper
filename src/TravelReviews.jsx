import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { countries } from './CountrySelect.jsx';
import { mapSearch } from './PlacesMap.jsx';
import { api } from './utils.js';

function GoogleReviews({ query }) {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function lookUp() {
    setBusy(true);
    setError('');
    try {
      setData(await api('/features/place-reviews?' + new URLSearchParams({ q: query })));
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  const place = data?.place;
  return <section className="border-top mt-4 pt-3">
    <h3 className="h5">Google Maps reviews</h3>
    <div className="d-flex flex-wrap gap-3 align-items-center">
      <a href={mapSearch(query)} target="_blank" rel="noreferrer">Open this search on Google Maps</a>
      {!data && <button className="btn btn-outline-primary btn-sm" disabled={busy} onClick={lookUp}>{busy ? 'Loading…' : 'Show reviews here'}</button>}
    </div>
    {error && <p className="text-danger mt-2" role="alert">{error}</p>}
    {data && !data.available && <p className="mt-2 mb-0">Use the Google Maps link to read reviews for this search.</p>}
    {data?.available && !place && <p className="mt-2 mb-0">Google Maps found no place matching this search.</p>}
    {place && <div className="mt-3">
      <strong>{place.displayName?.text}</strong> {place.formattedAddress}
      {place.rating && <p>{place.rating}/5 from {place.userRatingCount} ratings</p>}
      {place.googleMapsUri && <a href={place.googleMapsUri} target="_blank" rel="noreferrer">View this listing on Google Maps</a>}
      {place.attributions?.map(item => <p key={item.providerUri || item.provider}>
        {item.providerUri ? <a href={item.providerUri} target="_blank" rel="noreferrer">{item.provider}</a> : item.provider}
      </p>)}
      {place.reviews?.length > 0 && <p className="small mt-2">Top results by relevance on Google Maps for {query}.</p>}
      {place.reviews?.map(review => <article className="py-2 border-top" key={review.name}>
        <div className="d-flex gap-2 align-items-center">
          {review.authorAttribution?.photoUri && <img className="rounded-circle" width="26" height="26" alt="" src={review.authorAttribution.photoUri} />}
          {review.authorAttribution?.uri ? <a href={review.authorAttribution.uri} target="_blank" rel="noreferrer">{review.authorAttribution.displayName}</a>
            : <strong>{review.authorAttribution?.displayName}</strong>}
          <span>{review.rating}/5</span>
        </div>
        <p className="my-1">{review.text?.text || review.originalText?.text}</p>
        {review.visitDate?.year && <small>Visited {review.visitDate.month}/{review.visitDate.year} · </small>}
        {review.text?.languageCode !== review.originalText?.languageCode && review.originalText?.text && <small>Translated · </small>}
        {review.googleMapsUri && <a href={review.googleMapsUri} target="_blank" rel="noreferrer">Read original on Google Maps</a>}
      </article>)}
    </div>}
  </section>;
}

function ReviewResults({ target, user }) {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [rating, setRating] = useState('5');
  const [review, setReview] = useState('');
  const [visited, setVisited] = useState(false);
  const [busy, setBusy] = useState(false);
  const [revision, setRevision] = useState(0);

  useEffect(() => {
    const request = new AbortController();
    api('/features/reviews?' + new URLSearchParams(target), { signal: request.signal }).then(setData)
      .catch(err => { if (!request.signal.aborted) setError(err.message); });
    return () => request.abort();
  }, [target, revision]);

  async function submit(event) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setError('');
    setMessage('');
    try {
      await api('/features/reviews', { method: 'POST', body: { ...target, rating: Number(rating), text: review, visited } });
      setReview('');
      setVisited(false);
      setRevision(value => value + 1);
      setMessage('Your review was saved.');
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  const country = countries.find(item => item.code === target.countryCode);
  return <div className="mt-4">
    <h3>{target.place ? target.place + ', ' + country.name : country.name}</h3>
    <h4 className="h5">Tripper traveller reviews</h4>
    {error && <p className="text-danger" role="alert">{error}</p>}
    {!data && !error && <p role="status">Loading reviews…</p>}
    {data?.count === 0 && <p>No Tripper reviews yet. Share your experience if you’ve visited.</p>}
    {data?.count > 0 && <p><strong>{data.average.toFixed(1)} / 5</strong> from {data.count} {data.count === 1 ? 'review' : 'reviews'}</p>}
    {data?.reviews.map(item => <article className="border-top py-3" key={item.id}>
      <strong>{item.userName}</strong> · {item.rating}/5
      <p className="mb-1 feedback-message">{item.text}</p>
      <small>{new Date(item.createdAt).toLocaleDateString()}</small>
    </article>)}
    {user ? <form className="border-top pt-3" onSubmit={submit}>
      <h4 className="h5">Write or update your review</h4>
      <fieldset disabled={busy}>
        <label className="form-label" htmlFor="review-rating">Rating</label>
        <select className="form-select mb-2" id="review-rating" value={rating} onChange={e => setRating(e.target.value)}>
          {[5, 4, 3, 2, 1].map(value => <option key={value} value={value}>{value}/5</option>)}
        </select>
        <label className="form-label" htmlFor="review-text">What was your visit like?</label>
        <textarea className="form-control mb-2" id="review-text" rows={3} minLength={15} maxLength={1500}
          value={review} onChange={e => setReview(e.target.value)} required />
        <label className="form-check"><input className="form-check-input" type="checkbox" checked={visited}
          onChange={e => setVisited(e.target.checked)} required /> I visited this destination.</label>
        <button className="btn btn-primary mt-2" disabled={!visited || review.trim().length < 15}>{busy ? 'Saving…' : 'Save review'}</button>
        {message && <p className="text-success" role="status">{message}</p>}
      </fieldset>
    </form> : <Link to="/login?next=%2Freviews">Sign in to write a review</Link>}
    {target.place ? <GoogleReviews query={target.place + ', ' + country.name} />
      : <p className="mt-3 mb-0">Search a specific place above to see its Google Maps review options.</p>}
  </div>;
}

export default function TravelReviews({ user }) {
  const [countryCode, setCountryCode] = useState('');
  const [place, setPlace] = useState('');
  const [target, setTarget] = useState(null);

  function search(event) {
    event.preventDefault();
    setTarget({ countryCode, ...(place.trim() && { place: place.trim() }) });
  }

  return <section className="surface p-3 p-md-4 mb-4">
    <h2>Country and place reviews</h2>
    <p>Choose a country for traveller reviews, or search for a particular city, attraction or other place.</p>
    <form className="row g-3 align-items-end" onSubmit={search}>
      <div className="col-md"><label className="form-label" htmlFor="review-country">Country</label>
        <select className="form-select" id="review-country" value={countryCode} onChange={e => setCountryCode(e.target.value)} required>
          <option value="">Choose a country</option>
          {countries.map(country => <option key={country.code} value={country.code}>{country.name}</option>)}
        </select></div>
      <div className="col-md"><label className="form-label" htmlFor="review-place">Specific place (optional)</label>
        <input className="form-control" id="review-place" value={place} onChange={e => setPlace(e.target.value)}
          placeholder="e.g. a hotel, museum, restaurant or city" minLength={2} maxLength={100} /></div>
      <div className="col-md-auto"><button className="btn btn-primary">Find reviews</button></div>
    </form>
    {target && <ReviewResults key={JSON.stringify(target)} target={target} user={user} />}
  </section>;
}
