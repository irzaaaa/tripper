import { useState } from 'react'
import { geoEqualEarth, geoPath } from 'd3-geo'
import { feature } from 'topojson-client'
import topology from 'world-atlas/countries-50m.json'
import geography from './country-geography.json' with { type: 'json' }
import { countryName } from './CountrySelect.jsx'

const width = 960
const height = 500
const projection = geoEqualEarth().fitExtent([[8, 8], [width - 8, height - 8]], { type: 'Sphere' })
const path = geoPath(projection)
const codes = new Map(Object.entries(geography).filter(([, item]) => item.id).map(([code, item]) => [item.id, code]))
const shapes = feature(topology, topology.objects.countries).features.map(item => ({
  code: codes.get(item.id) || (item.properties.name === 'Kosovo' ? 'XK' : ''),
  name: item.properties.name, path: path(item), area: path.area(item),
}))
const covered = new Set(shapes.filter(item => item.area >= 2).map(item => item.code))
const dots = Object.entries(geography).filter(([code]) => !covered.has(code)).map(([code, item]) => ({
  code, coordinates: projection(item.coordinates),
}))
const ocean = path({ type: 'Sphere' })

export default function ScratchMap({ visited, selected, onSelect }) {
  const [zoomed, setZoomed] = useState(false)

  function styles(code) {
    return ['scratch-country', visited.has(code) && 'visited', code && selected === code && 'selected'].filter(Boolean).join(' ')
  }

  return <div>
    <div className="d-flex justify-content-end mb-2">
      <button type="button" className="btn btn-sm btn-outline-primary" aria-pressed={zoomed} onClick={() => setZoomed(!zoomed)}>
        {zoomed ? 'Fit world' : 'Zoom in'}
      </button>
    </div>
    <div className={'scratch-viewport' + (zoomed ? ' zoomed' : '')}>
    <svg viewBox={'0 0 ' + width + ' ' + height} className="scratch-map" role="group" aria-label="World scratch map">
      <path className="scratch-ocean" d={ocean} />
      {shapes.map((item, index) => <path key={index} d={item.path} className={styles(item.code)}
        onClick={() => item.code && onSelect(item.code)} aria-label={item.code ? countryName(item.code) : item.name}>
        <title>{item.code ? countryName(item.code) : item.name}{visited.has(item.code) ? ' (visited)' : ''}</title>
      </path>)}
      {dots.map(({ code, coordinates: [x, y] }) => <circle key={code} cx={x} cy={y} r={3} className={styles(code)}
        onClick={() => onSelect(code)} aria-label={countryName(code)}>
        <title>{countryName(code)}{visited.has(code) ? ' (visited)' : ''}</title>
      </circle>)}
    </svg>
    </div>
  </div>
}
