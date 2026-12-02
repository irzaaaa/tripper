import { worldwideCountries } from '../server/countries.js'

export const countries = [...worldwideCountries].sort((a, b) => a.name.localeCompare(b.name))
export const countryName = code => countries.find(country => country.code === code)?.name || code

export default function CountrySelect({ id, value, onChange, required = true, empty = 'Choose a country or territory' }) {
  return <select className="form-select" id={id} value={value} onChange={event => onChange(event.target.value)} required={required}>
    <option value="">{empty}</option>
    {countries.map(country => <option key={country.code} value={country.code}>{country.name}</option>)}
  </select>
}
