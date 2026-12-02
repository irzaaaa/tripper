import { useEffect, useState } from 'react';
import { api, apiUrl } from './utils.js';
import { worldwideCountries } from '../server/countries.js';

const offline = [...worldwideCountries].sort((a, b) => a.name.localeCompare(b.name));
const fields = [
  ['Region', country => country.region],
  ['Subregion', country => country.subregion],
  ['Capital', country => country.capital],
  ['Population', country => country.population?.toLocaleString()],
  ['Currencies', country => country.currencies?.map(c => c.name + ' (' + c.code + ')').join(', ')],
  ['Languages', country => country.languages?.join(', ')],
];

export function CountryPhoto({ country, city }) {
  const [photo, setPhoto] = useState(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    const request = new AbortController();
    const endpoint = city ? '/features/city-photo?' + new URLSearchParams({ city, countryCode: country.code })
      : '/features/country-photo/' + country.code;
    api(endpoint, { signal: request.signal }).then(setPhoto).catch(() => {});
    return () => request.abort();
  }, [country.code, city]);

  return <figure className="country-photo mb-0">
    {photo?.url && !failed ? <img src={photo.url} alt={'View of ' + (city || country.name)} onError={() => setFailed(true)} />
      : <div className="country-photo-flag"><img src={apiUrl('/features/flag/' + country.code)}
        alt={country.name + ' flag'} onError={event => { event.currentTarget.hidden = true; }} /></div>}
    <figcaption>{city || country.name}{photo?.credit && !failed && <> ? <a href={photo.credit} target="_blank" rel="noreferrer">Photo credit</a></>}</figcaption>
  </figure>;
}

export default function CountryComparison() {
  const [catalogue, setCatalogue] = useState({ countries: offline });
  const [first, setFirst] = useState('');
  const [second, setSecond] = useState('');

  useEffect(() => {
    const controller = new AbortController();
    api('/features/countries', { signal: controller.signal }).then(setCatalogue).catch(() => {
      if (!controller.signal.aborted) setCatalogue({ countries: offline, source: 'Tripper offline catalogue' });
    });
    return () => controller.abort();
  }, []);

  const a = catalogue.countries.find(country => country.code === first);
  const b = catalogue.countries.find(country => country.code === second);

  return <section className="surface p-3 p-md-4 mb-4">
    <h2>Compare countries</h2>
    <p className="text-secondary">Choose two countries or territories to see their details side by side.</p>
    <div className="row g-3">
      {[[first, setFirst, 'First country'], [second, setSecond, 'Second country']].map(([value, change, label], index) =>
        <div className="col-md-6" key={label}>
          <label className="form-label" htmlFor={'compare-country-' + index}>{label}</label>
          <select id={'compare-country-' + index} className="form-select" value={value} onChange={event => change(event.target.value)}>
            <option value="">Choose a country or territory</option>
            {catalogue.countries.map(country => <option key={country.code} value={country.code}
              disabled={country.code === (index ? first : second)}>{country.name}</option>)}
          </select>
        </div>)}
    </div>
    {(a || b) && <div className="country-photo-grid mt-3">{[a, b].filter(Boolean).map(country =>
      <CountryPhoto key={country.code} country={country} />)}</div>}
    {a && b && <div className="table-responsive mt-4">
      <table className="table align-middle">
        <thead><tr><th scope="col">Country detail</th>{[a, b].map(country => <th scope="col" key={country.code}>
          {country.flag && <img src={country.flag} alt="" width="30" className="me-2" />}{country.name}
        </th>)}</tr></thead>
        <tbody>{fields.map(([label, read]) => <tr key={label}><th scope="row">{label}</th>
          <td>{read(a) || 'Unavailable'}</td><td>{read(b) || 'Unavailable'}</td>
        </tr>)}</tbody>
      </table>
      <p className="small text-secondary mb-0" role="status">
        {!catalogue.source ? 'Loading reference details...' : catalogue.source === 'REST Countries'
          ? 'Reference data from REST Countries.' : 'Live reference data is unavailable. Some country details are missing.'}
      </p>
    </div>}
  </section>;
}
