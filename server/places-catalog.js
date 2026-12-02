const cities = {
  london: [
    ['British Museum', 51.5194, -0.127, 'Culture', 0],
    ['Trafalgar Square', 51.508, -0.1281, 'Culture', 0],
    ['National Gallery', 51.5089, -0.1283, 'Culture', 0],
    ['Hyde Park', 51.5073, -0.1657, 'Nature', 0],
    ['Kensington Gardens', 51.5069, -0.1808, 'Nature', 0],
    ['Tower Bridge riverside viewpoint', 51.5056, -0.0763, 'Culture', 0],
    ['Borough Market', 51.5055, -0.091, 'Food', 0],
    ['Greenwich Park', 51.4767, -0.0015, 'Relaxation', 0],
  ],
  paris: [
    ['Jardin du Luxembourg', 48.8462, 2.3372, 'Nature', 0],
    ['Place des Vosges', 48.8556, 2.3655, 'Culture', 0],
    ['Champ de Mars', 48.8556, 2.2986, 'Nature', 0],
    ['Jardin des Tuileries', 48.8634, 2.327, 'Relaxation', 0],
    ['Marché des Enfants Rouges', 48.8628, 2.3617, 'Food', 0],
    ['Place du Trocadéro', 48.8628, 2.2874, 'Culture', 0],
  ],
  dubai: [
    ['Dubai Fountain promenade', 25.1954, 55.2751, 'Culture', 0],
    ['Al Fahidi Historical Neighbourhood', 25.2636, 55.3009, 'Culture', 0],
    ['Dubai Gold Souk', 25.269, 55.2963, 'Culture', 0],
    ['Kite Beach', 25.1669, 55.2052, 'Relaxation', 0],
    ['Dubai Marina Walk', 25.0852, 55.1486, 'Relaxation', 0],
    ['Jumeirah Beach', 25.1967, 55.233, 'Nature', 0],
  ],
  tokyo: [
    ['Sensō-ji', 35.7148, 139.7967, 'Culture', 0],
    ['Ueno Park', 35.7156, 139.7745, 'Nature', 0],
    ['Meiji Shrine', 35.6764, 139.6993, 'Culture', 0],
    ['Yoyogi Park', 35.6716, 139.6949, 'Nature', 0],
    ['Tsukiji Outer Market', 35.6655, 139.7707, 'Food', 0],
    ['Shibuya Crossing', 35.6595, 139.7006, 'Culture', 0],
  ],
  kyoto: [
    ['Fushimi Inari Taisha', 34.9671, 135.7727, 'Culture', 0],
    ['Arashiyama Bamboo Grove', 35.017, 135.6713, 'Nature', 0],
    ['Yasaka Shrine', 35.0037, 135.7785, 'Culture', 0],
    ['Maruyama Park', 35.0036, 135.7806, 'Relaxation', 0],
    ['Nishiki Market', 35.005, 135.765, 'Food', 0],
    ['Philosopher’s Path', 35.025, 135.794, 'Nature', 0],
  ],
  lahore: [
    ['Lahore Fort', 31.5881, 74.3154, 'Culture'],
    ['Badshahi Mosque', 31.588, 74.3107, 'Culture'],
    ['Greater Iqbal Park', 31.5935, 74.3097, 'Nature'],
    ['Bagh-e-Jinnah', 31.5515, 74.3319, 'Nature'],
    ['Wazir Khan Mosque', 31.5831, 74.3233, 'Culture'],
    ['Gawalmandi Food Street', 31.5698, 74.3248, 'Food'],
  ],
  islamabad: [
    ['Faisal Mosque', 33.7295, 73.0372, 'Culture'],
    ['Daman-e-Koh', 33.7389, 73.0556, 'Nature'],
    ['Fatima Jinnah Park', 33.7004, 73.0228, 'Nature'],
    ['Pakistan Monument', 33.6934, 73.0685, 'Culture'],
    ['Trail 5, Margalla Hills', 33.7461, 73.0662, 'Adventure'],
    ['Lok Virsa Museum', 33.6866, 73.0705, 'Culture'],
  ],
  karachi: [
    ['Frere Hall', 24.8471, 67.0324, 'Culture'],
    ['Clifton Beach', 24.8003, 67.0281, 'Nature'],
    ['Mohatta Palace', 24.8142, 67.0315, 'Culture'],
    ['Empress Market', 24.8626, 67.0305, 'Food'],
    ['Quaid-e-Azam House Museum', 24.8507, 67.033, 'Culture'],
  ],
  singapore: [
    ['Merlion Park', 1.2868, 103.8545, 'Culture', 0],
    ['Singapore Botanic Gardens', 1.3138, 103.8159, 'Nature', 0],
    ['Maxwell Food Centre', 1.2803, 103.8447, 'Food', 0],
    ['Henderson Waves', 1.2778, 103.8171, 'Adventure', 0],
    ['Supertree Grove', 1.2816, 103.8641, 'Nature', 0],
  ],
  istanbul: [
    ['Sultanahmet Square', 41.006, 28.9759, 'Culture', 0],
    ['Gülhane Park', 41.013, 28.9808, 'Nature', 0],
    ['Grand Bazaar', 41.0107, 28.968, 'Culture', 0],
    ['Spice Bazaar', 41.0165, 28.9706, 'Food', 0],
    ['Ortaköy Square', 41.0478, 29.0268, 'Relaxation', 0],
  ],
  hunza: [
    ['Baltit Fort', 36.3256, 74.6695, 'Culture'],
    ['Altit Fort', 36.3234, 74.6838, 'Culture'],
    ['Duikar viewpoint', 36.3298, 74.6935, 'Nature'],
    ['Attabad Lake', 36.3284, 74.8612, 'Nature'],
  ],
  skardu: [
    ['Kharpocho Fort', 35.3014, 75.617, 'Culture'],
    ['Katpana Cold Desert', 35.3117, 75.6067, 'Nature'],
    ['Satpara Lake', 35.2312, 75.6365, 'Nature'],
  ],
};

const countries = { london: ['united kingdom','uk'], paris: ['france'], dubai: ['united arab emirates','uae'], tokyo: ['japan'], kyoto: ['japan'], lahore: ['pakistan'], islamabad: ['pakistan'], karachi: ['pakistan'], singapore: ['singapore'], istanbul: ['turkey', 'türkiye'], hunza: ['pakistan'], skardu: ['pakistan'] };
const regionalBases = { france: 'paris', pakistan: 'islamabad', japan: 'tokyo', 'united kingdom': 'london', 'united arab emirates': 'dubai', turkey: 'istanbul', türkiye: 'istanbul' };

export function catalogPlaces(query) {
  const [first, ...qualifiers] = query.toLowerCase().split(',').map(part => part.trim());
  const regional = !qualifiers.length && Object.hasOwn(regionalBases, first);
  const city = regional ? regionalBases[first] : first === 'hunza valley' ? 'hunza' : first;
  if (!Object.hasOwn(cities, city) || (qualifiers.length && !countries[city].includes(qualifiers.at(-1)))) return [];
  return cities[city].map(([name, lat, lon, category, priceRank = null], index) => ({
    id: city + '-' + index, name, location: { lat, lon }, category, priceRank,
    ...(regional && { address: city[0].toUpperCase() + city.slice(1) }),
    mapsUrl: 'https://www.openstreetmap.org/?mlat=' + lat + '&mlon=' + lon + '#map=17/' + lat + '/' + lon,
  }));
}
