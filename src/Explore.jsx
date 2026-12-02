import { useEffect, useState } from 'react';
import {
  ArrowLeft, ArrowRight, ChevronLeft, ChevronRight, Compass, Hotel, UsersRound, Star, ImageOff, MapPin, Search, SlidersHorizontal,
  Utensils, WalletCards, BusFront,
} from 'lucide-react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { api, categories, money } from './utils.js';
import { MAX_BUDGET } from '../server/travel.js';
import { DestinationSearch } from './DestinationSearch.jsx';
import PlacesMap from './PlacesMap.jsx';
import { SelectMenu } from './TripControls.jsx';

const styleLabels = {
  Nature: 'Nature · Parks and scenery',
  Adventure: 'Adventure · Outdoor activities',
  Culture: 'Culture · History and museums',
  Food: 'Food · Local markets and dining',
  Relaxation: 'Relaxation · Slow-paced outings',
};

function SearchForm({ filters, onSearch }) {
  const [q, setQuery] = useState(filters.get('q') || '');
  const [placeId, setPlaceId] = useState(filters.get('placeId') || '');
  const [category, setCategory] = useState(filters.get('category') || '');
  const [maxCost, setMaxCost] = useState(filters.get('maxCost') || '');

  function submit(event) {
    event.preventDefault();
    const next = new URLSearchParams();
    if (q.trim()) next.set('q', q.trim());
    if (q.trim() && placeId) next.set('placeId', placeId);
    if (category) next.set('category', category);
    if (maxCost !== '') next.set('maxCost', maxCost);
    onSearch(next);
  }

  return (
    <form className="destination-search surface" role="search" aria-label="Find destinations" onSubmit={submit}>
      <div className="search-field">
        <label className="form-label" htmlFor="destination-search">Destination</label>
        <DestinationSearch value={q} onChange={value => {
          setQuery(value);
          setPlaceId('');
        }} onSelect={place => {
          setQuery(place.label);
          setPlaceId(place.id || '');
        }} />
      </div>
      <div className="search-field">
        <label className="form-label" htmlFor="travel-style">Travel style</label>
        <SelectMenu id="travel-style" value={category} icon={Compass}
          options={[{ value: '', label: 'Any style' }, ...categories.map(value => ({ value, label: styleLabels[value] }))]}
          onChange={setCategory} />
      </div>
      <div className="search-field">
        <label className="form-label" htmlFor="daily-budget">Daily budget (PKR)</label>
        <div className="search-control">
          <WalletCards size={18} aria-hidden="true" />
          <input className="form-control" id="daily-budget" type="number" min="0" step="0.01"
            placeholder="Any budget" max={MAX_BUDGET} value={maxCost} onChange={event => setMaxCost(event.target.value)} />
        </div>
      </div>
      <button className="btn btn-primary search-submit" type="submit">
        <Search size={18} aria-hidden="true" /> Find destinations
      </button>
    </form>
  );
}

function useDestinationData(path) {
  const [result, setResult] = useState({ path: '', data: null, error: '' });

  useEffect(() => {
    const request = new AbortController();
    api(path, { signal: request.signal })
      .then(data => {
        if (!request.signal.aborted) setResult({ path, data, error: '' });
      })
      .catch(error => {
        if (!request.signal.aborted) setResult({ path, data: null, error: error.message });
      });
    return () => request.abort();
  }, [path]);

  if (result.path !== path) return { busy: true };
  return result;
}

function Recommendations({ query, destination }) {
  const { data, busy, error } = useDestinationData('/discovery/recommendations?' + query);
  return (
    <section className="surface recommendation-panel" aria-labelledby="recommendation-title">
      <h2 id="recommendation-title">Things to do in {destination}</h2>
      {busy && <p role="status">Finding places to visit…</p>}
      {error && <p role="alert">{error}</p>}
      
      {data?.recommendations?.length > 0 && <Link className="btn btn-primary mb-3" to={'/planner?' + new URLSearchParams({
        place: destination, style: new URLSearchParams(query).get('category') || '', placeId: new URLSearchParams(query).get('placeId') || ''
      })}>Plan this trip <ArrowRight size={17} /></Link>}
      {data?.economical && <p>Showing lower-cost options first. Check current admission and other fees before visiting.</p>}
      {data?.recommendations?.length === 0 && <p>{data.unresolved ? "Destination not found. Try adding the country name." : "No matching places found. Try a broader style or budget."}</p>}
      {data?.recommendations?.length > 0 && (
        <div className="recommendation-maps">
          {data.source === 'google' && <div className="maps-credit">Google Maps</div>}
          <ul className="recommendation-grid">
            {data.recommendations.map(place => (
              <li key={place.id}>
                <a href={place.mapsUrl} target="_blank" rel="noreferrer">{place.name} <ArrowRight size={15} aria-hidden="true" /></a>
                <span>{place.address}</span>
                {place.sourceUrl && <small><a href={place.sourceUrl} target="_blank" rel="noreferrer">About this place on Wikipedia</a></small>}
                <small>{place.priceRank === 0 ? "No admission fee listed" : place.feeRequired ? "Admission fee applies" : "Admission fee unknown"}</small>
              </li>
            ))}
          </ul>
        </div>
      )}
      {data?.recommendations && <PlacesMap destination={destination} stops={data.recommendations} />}
    </section>
  );
}

function DestinationImage({ destination, className, alt = '', eager = false }) {
  const [failedImage, setFailedImage] = useState('');

  if (!destination.image || failedImage === destination.image) {
    return (
      <div className={`destination-placeholder ${className}`} aria-hidden="true">
        <ImageOff size={34} strokeWidth={1.4} />
      </div>
    );
  }
  return <img className={className} src={destination.image} alt={alt} loading={eager ? 'eager' : 'lazy'}
    onError={() => setFailedImage(destination.image)} />;
}

function DestinationCard({ destination }) {
  return (
    <article className="h-100">
      <Link className="destination-card destination-card-link card h-100" to={`/destinations/${destination._id}`}
        aria-label={`Explore ${destination.name}`}>
        <div className="destination-card-image">
          <DestinationImage destination={destination} className="destination-photo" />
          <span className="card-location"><MapPin size={14} aria-hidden="true" />{destination.region}</span>
        </div>
        <div className="card-body">
          <div className="tag-group">
            {destination.categories.map(category => <span className="destination-tag" key={category}>{category}</span>)}
          </div>
          <h3>{destination.name}</h3>
          <p>{destination.description}</p>
          <div className="destination-card-bottom">
            <div><strong>{money(destination.estimatedCost)}</strong><span> / day</span></div>
            <span className="destination-card-action">View guide <ArrowRight size={17} aria-hidden="true" /></span>
          </div>
        </div>
      </Link>
    </article>
  );
}

function DestinationGrid({ destinations }) {
  return (
    <div className="row g-4">
      {destinations.map(destination => (
        <div key={destination._id} className="col-12 col-sm-6 col-lg-4">
          <DestinationCard destination={destination} />
        </div>
      ))}
    </div>
  );
}

export function Home() {
  const { data, busy, error } = useDestinationData('/destinations');
  const destinations = data?.destinations || [];
  const featured = ['Hunza Valley', 'Skardu', 'Lahore']
    .map(name => destinations.find(destination => destination.name === name))
    .filter(Boolean);
  const suggestions = [...featured, ...destinations.filter(destination => !featured.includes(destination))].slice(0, 6);
  const carouselItems = ['Hunza Valley', 'Kuala Lumpur', 'Dubai', 'Baku']
    .map(name => destinations.find(destination => destination.name === name)).filter(Boolean);
  const [slide, setSlide] = useState(0);
  useEffect(() => {
    if (carouselItems.length < 2) return undefined;
    const timer = window.setInterval(() => setSlide(current => (current + 1) % carouselItems.length), 5500);
    return () => window.clearInterval(timer);
  }, [carouselItems.length]);

  const destination = carouselItems[slide % carouselItems.length];
  const journeyLinks = [
    ['/planner', Compass, 'Build an itinerary', 'Put destinations, travel dates and costs in one plan.'],
    ['/community', UsersRound, 'Find travel companions', 'See where other travellers are going and request to join.'],
    ['/reviews', Star, 'Read community reviews', 'Find first-hand advice on cities, stays and things to do.'],
  ];

  return (
    <>
      <section className="trip-hero destination-carousel" aria-labelledby="hero-title">
        {destination?.image && <div className="carousel-backdrop" key={destination._id}
          style={{ backgroundImage: `linear-gradient(90deg, rgba(11,25,47,.92), rgba(11,25,47,.27)), url("${destination.image}")` }} />}
        <div className="site-container hero-inner">
          <div className="hero-content">
            {destination ? <>
              <span className="carousel-country"><MapPin size={15} aria-hidden="true" /> {destination.region}</span>
              <h1 id="hero-title">{destination.name}</h1>
              <p>{destination.description}</p>
            </> : <>
              <h1 id="hero-title">Where are you going next?</h1>
              <p>Find places worth the trip, build your route and meet the people heading the same way.</p>
            </>}
            <div className="hero-actions">
              <Link className="btn hero-button" to={destination ? `/destinations/${destination._id}` : '/destinations'}>Explore destinations <ArrowRight size={18} aria-hidden="true" /></Link>
            </div>
            {carouselItems.length > 1 && <div className="carousel-controls" role="group" aria-label="Featured destinations">
              <button className="carousel-arrow" type="button" aria-label="Previous featured destination"
                onClick={() => setSlide(current => (current - 1 + carouselItems.length) % carouselItems.length)}><ChevronLeft size={20} /></button>
              <div className="carousel-dots">{carouselItems.map((item, index) => <button key={item._id} type="button"
                aria-label={`Show ${item.name}`} aria-pressed={slide === index} className={slide === index ? 'active' : ''}
                onClick={() => setSlide(index)} />)}</div>
              <button className="carousel-arrow" type="button" aria-label="Next featured destination"
                onClick={() => setSlide(current => (current + 1) % carouselItems.length)}><ChevronRight size={20} /></button>
            </div>}
          </div>
        </div>
      </section>
      <section className="site-container journey-section" aria-label="Plan and explore with Tripper">
        {journeyLinks.map(([to, Icon, label, description]) => <Link className="journey-link" key={to} to={to}>
          <Icon size={22} aria-hidden="true" />
          <span><strong>{label}</strong><small>{description}</small></span>
          <ArrowRight size={17} aria-hidden="true" />
        </Link>)}
      </section>
      <section className="site-container page-section home-destinations" aria-labelledby="featured-title">
        <div className="section-heading">
          <div>
            <div className="eyebrow"><span /> DESTINATIONS</div>
            <h2 id="featured-title">Featured destinations</h2>
          </div>
          <Link className="btn btn-outline-primary" to="/destinations">See all destinations <ArrowRight size={17} aria-hidden="true" /></Link>
        </div>
        {busy && <p role="status">Loading destinationsâ€¦</p>}
        {error && <div className="alert alert-warning" role="alert">{error}</div>}
        {data && suggestions.length === 0 && <p>Destinations will appear here when theyâ€™re added.</p>}
        <DestinationGrid destinations={suggestions} />
      </section>
    </>
  );
}

export function Destinations() {
  const [filters, setFilters] = useSearchParams();
  const query = filters.toString();
  const catalogFilters = new URLSearchParams(filters);
  catalogFilters.delete('placeId');
  const destination = filters.get('q')?.trim();
  if (destination?.endsWith(', Pakistan')) catalogFilters.set('q', destination.slice(0, -10));
  const { data, busy, error } = useDestinationData('/destinations?' + catalogFilters);
  const destinations = data?.destinations || [];

  return (
    <section className="site-container page-section">
      <div className="page-intro">
        <div className="eyebrow"><span /> EXPLORE</div>
        <h1>Find your next destination</h1>
        <p>Search by place, travel style, or estimated daily cost for one traveller.</p>
      </div>
      {destination ? (
        <details key={query} className="search-edit">
          <summary>Edit search</summary>
          <SearchForm key={query} filters={filters} onSearch={setFilters} />
        </details>
      ) : <SearchForm key={query} filters={filters} onSearch={setFilters} />}
      {destination && <Recommendations key={query} query={query} destination={destination} />}
      <div className="search-results">
        {busy && <p role="status">Loading destinationsâ€¦</p>}
        {error && <div className="alert alert-warning" role="alert">{error}</div>}
        {(data || query) && (
          <div className="results-heading">
            <p role="status">{data && (destination ? `Tripper catalogue | ${destinations.length} matches` : `${destinations.length} ${destinations.length === 1 ? "destination" : "destinations"}`)}</p>
            {query && (
              <button className="btn btn-outline-primary" type="button" onClick={() => setFilters({})}>Clear filters</button>
            )}
          </div>
        )}
        {!destination && data && destinations.length === 0 && (
          <div className="surface empty-results">
            <SlidersHorizontal size={26} aria-hidden="true" />
            <h2>No matching destinations</h2>
            <p>Try a different search or increase your daily budget.</p>
          </div>
        )}
        <DestinationGrid destinations={destinations} />
      </div>
    </section>
  );
}

export function Destination() {
  const { id } = useParams();
  const { data, busy, error } = useDestinationData(`/destinations/${encodeURIComponent(id)}`);
  const destination = data?.destination;

  return (
    <section className="site-container page-section">
      <Link className="back-link" to="/destinations"><ArrowLeft size={17} aria-hidden="true" /> All destinations</Link>
      {busy && <p role="status">Loading destinationâ€¦</p>}
      {error && <div className="alert alert-warning" role="alert">{error}</div>}
      {destination && (
        <>
          <div className="detail-overview surface">
            <DestinationImage destination={destination} className="detail-photo" alt={destination.name} eager />
            <div className="detail-intro">
              <div className="eyebrow"><MapPin size={15} aria-hidden="true" /> {destination.region}</div>
              <h1>{destination.name}</h1>
              <p>{destination.description}</p>
              <div className="tag-group">
                {destination.categories.map(category => <span className="destination-tag" key={category}>{category}</span>)}
              </div>
              <Link className="btn btn-primary" to={`/planner?destination=${destination._id}`}>
                Plan this trip <ArrowRight size={18} aria-hidden="true" />
              </Link>
            </div>
          </div>
          <div className="detail-sections">
            <section className="surface detail-panel">
              <h2>Estimated daily costs</h2>
              <dl className="cost-list">
                <div><dt><Hotel size={18} aria-hidden="true" /> Stay <span>per room, per night</span></dt><dd>{money(destination.accommodation)}</dd></div>
                <div><dt><Utensils size={18} aria-hidden="true" /> Food <span>per traveller</span></dt><dd>{money(destination.food)}</dd></div>
                <div><dt><BusFront size={18} aria-hidden="true" /> Transport <span>per traveller</span></dt><dd>{money(destination.transportation)}</dd></div>
              </dl>
            </section>
            <section className="surface detail-panel">
              <h2>Things to do</h2>
              {destination.activities.length === 0 ? <p>Activities will appear here when theyâ€™re added.</p> : (
                <div className="table-responsive">
                  <table className="table detail-table">
                    <thead><tr><th scope="col">Activity</th><th scope="col">Style</th><th scope="col">Per traveller</th></tr></thead>
                    <tbody>{destination.activities.map((activity, index) => (
                      <tr key={`${activity.name}-${index}`}>
                        <td>{activity.name}</td><td>{activity.category}</td><td>{activity.cost ? money(activity.cost) : 'Free'}</td>
                      </tr>
                    ))}</tbody>
                  </table>
                </div>
              )}
            </section>
          </div>
        </>
      )}
    </section>
  );
}

