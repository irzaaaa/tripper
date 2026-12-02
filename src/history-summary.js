import { completedCity, visitedCityKey } from '../server/trip-destination.js'
import geography from './country-geography.json' with { type: 'json' }

const worldStateCount = Object.values(geography).filter(item => item.state).length

export function summarizeHistory(data) {
  const countries = new Set(data.legacyCountries)
  const cities = new Map()
  const repeats = new Map()
  const knownDates = new Map()

  function add(code, city) {
    if (!geography[code]) return
    countries.add(code)
    if (city) {
      const cityKey = visitedCityKey(code, city)
      if (cityKey) cities.set(code + ':' + cityKey, { countryCode: code, cityKey, name: cityKey === 'new york city' ? 'New York City' : city })
    }
  }

  for (const trip of data.completed) {
    const code = trip.visitedCountryCode
    if (!geography[code]) continue
    add(code, completedCity(trip))
    repeats.set(code, (repeats.get(code) || 0) + 1)
    const ranges = knownDates.get(code) || []
    ranges.push([trip.startDate, trip.endDate])
    knownDates.set(code, ranges)
  }
  const manualDates = new Map()
  for (const visit of data.manual) {
    const code = visit.countryCode
    add(code, visit.city)
    const covered = (knownDates.get(code) || []).some(([start, end]) => visit.visitedOn >= start && visit.visitedOn <= end)
    if (!covered) {
      const dates = manualDates.get(code) || new Set()
      dates.add(visit.visitedOn)
      manualDates.set(code, dates)
    }
  }
  for (const [code, dates] of manualDates) {
    const datedCount = [...dates].filter(Boolean).length
    const completedCount = repeats.get(code) || 0
    repeats.set(code, completedCount + datedCount + (!completedCount && !datedCount ? 1 : 0))
  }

  const continents = new Set([...countries].map(code => geography[code]?.continent).filter(Boolean))
  const visitedStates = [...countries].filter(code => geography[code]?.state).length
  const progress = {
    trips: data.completed.length,
    foreign: data.homeCountryCode ? [...countries].filter(code => code !== data.homeCountryCode).length : 0,
    countries: countries.size,
    cities: cities.size,
    continents: continents.size,
    solo: data.completed.filter(trip => trip.travelers === 1).length,
    repeat: Math.max(0, ...repeats.values()),
  }
  return { countries, cities, continents, progress, percent: 100 * visitedStates / worldStateCount, worldStateCount }
}
