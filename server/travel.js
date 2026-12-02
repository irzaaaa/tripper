export const categories = ['Nature', 'Adventure', 'Culture', 'Food', 'Relaxation'];
export const MAX_TRIP_DAYS = 30;
export const MAX_TRAVELERS = 30;
export const MAX_DAY_ACTIVITIES = 20;
export const MAX_DESTINATION_ACTIVITIES = 40;
export const MAX_DESTINATION_RATE = 1_000_000;
export const MAX_BUDGET = 1_000_000_000;
export const MAX_TRIP_COST = 10_000_000_000;

const millisecondsPerDay = 86_400_000;

function invalid(message) {
  const error = new Error(message);
  error.status = 400;
  throw error;
}

function object(value, label) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    invalid(`Enter valid ${label}.`);
  }
  return value;
}

function text(value, label, limit, optional = false) {
  if (optional && value == null) return '';
  if (typeof value !== 'string') invalid(`Enter ${label}.`);
  const clean = value.trim();
  if (!clean && !optional) invalid(`Enter ${label}.`);
  if (clean.length > limit) invalid(`${label} must be ${limit} characters or fewer.`);
  return clean;
}

function cents(value) {
  if (typeof value !== 'number' && typeof value !== 'string') return 0;
  const number = Number(value);
  return Number.isFinite(number) && number >= 0 ? Math.round(number * 100) : 0;
}

function money(value, label, limit) {
  const amount = typeof value === 'string' ? value.trim() : value;
  if (typeof amount !== 'number' && (typeof amount !== 'string' || !/^\d+(\.\d{1,2})?$/.test(amount))) {
    invalid(`${label} must be a valid PKR amount.`);
  }
  const number = Number(amount);
  if (!Number.isFinite(number) || number < 0 || number > limit || number !== cents(number) / 100) {
    invalid(`${label} must be between 0 and ${limit.toLocaleString('en-PK')} PKR with up to two decimal places.`);
  }
  return cents(number) / 100;
}

function categoryList(value, label, required = false) {
  if (value == null && !required) return [];
  if (!Array.isArray(value) || value.length > categories.length || value.some(category => !categories.includes(category))) {
    invalid(`Choose ${label} from the available categories.`);
  }
  if (required && !value.length) invalid('Choose at least one destination category.');
  return [...new Set(value)];
}

function imagePath(value) {
  const image = text(value, 'Image address', 500, true);
  if (!image || (/^\/images\/[a-z\d._/-]+$/i.test(image) && !image.includes('..'))) return image;

  let address;
  try {
    address = new URL(image);
  } catch {
    invalid('Use an HTTPS image URL or a path under /images/.');
  }
  if (address.protocol !== 'https:' || !image.startsWith('https://') || address.username || address.password) {
    invalid('Use an HTTPS image URL or a path under /images/.');
  }
  return image;
}

export function normalizeDestination(value) {
  const input = object(value, 'destination details');
  const sourceActivities = input.activities ?? [];
  if (!Array.isArray(sourceActivities) || sourceActivities.length > MAX_DESTINATION_ACTIVITIES) {
    invalid(`A destination can have up to ${MAX_DESTINATION_ACTIVITIES} activities.`);
  }
  const destination = {
    name: text(input.name, 'Destination name', 100),
    region: text(input.region, 'Region', 100),
    description: text(input.description, 'Description', 1000),
    image: imagePath(input.image),
    categories: categoryList(input.categories, 'destination categories', true),
    accommodation: money(input.accommodation, 'Accommodation rate', MAX_DESTINATION_RATE),
    food: money(input.food, 'Food rate', MAX_DESTINATION_RATE),
    transportation: money(input.transportation, 'Transportation rate', MAX_DESTINATION_RATE),
    activities: sourceActivities.map(value => {
      const activity = object(value, 'activity details');
      if (!categories.includes(activity.category)) invalid('Choose a category for each activity.');
      return {
        name: text(activity.name, 'Activity name', 100),
        category: activity.category,
        cost: money(activity.cost, 'Activity rate', MAX_DESTINATION_RATE),
      };
    }),
  };
  destination.estimatedCost = (cents(destination.accommodation) + cents(destination.food) + cents(destination.transportation)) / 100;
  return destination;
}

function dateValue(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value) || value.startsWith('0000')) {
    invalid('Enter a valid start date and end date.');
  }
  const date = new Date(`${value}T00:00:00Z`);
  if (!Number.isFinite(date.getTime()) || date.toISOString().slice(0, 10) !== value) {
    invalid('Enter a valid start date and end date.');
  }
  return date.getTime();
}

export function dateRange(startDate, endDate) {
  const start = dateValue(startDate);
  const end = dateValue(endDate);
  if (end < start) invalid('The end date must be on or after the start date.');
  const length = (end - start) / millisecondsPerDay + 1;
  if (length > MAX_TRIP_DAYS) invalid(`Trips can be up to ${MAX_TRIP_DAYS} days long.`);

  return Array.from({ length }, (_, index) => new Date(start + index * millisecondsPerDay).toISOString().slice(0, 10));
}

function tripDetails(input, destination) {
  const rawDestinationId = destination ? destination._id : input.destinationId;
  const destinationId = rawDestinationId ? String(rawDestinationId) : null;
  if (destinationId !== null && !/^[a-f\d]{24}$/i.test(destinationId)) {
    invalid('Choose a destination.');
  }
  const destinationName = text(destination ? destination.name : input.destinationName, 'Destination name', 100);
  const title = text(input.title, 'Trip name', 100, true);
  const rawTravelers = input.travelers;
  if (typeof rawTravelers !== 'number' && (typeof rawTravelers !== 'string' || !/^\d+$/.test(rawTravelers.trim()))) {
    invalid(`Enter between 1 and ${MAX_TRAVELERS} travelers.`);
  }
  const travelers = Number(rawTravelers);
  if (!Number.isInteger(travelers) || travelers < 1 || travelers > MAX_TRAVELERS) {
    invalid(`Enter between 1 and ${MAX_TRAVELERS} travelers.`);
  }
  return {
    title: title || `${destinationName.slice(0, 95)} trip`,
    destinationId,
    destinationName,
    startDate: input.startDate,
    endDate: input.endDate,
    travelers,
    budget: money(input.budget, 'Trip budget', MAX_BUDGET),
    preferences: categoryList(input.preferences, 'activity preferences'),
  };
}

export function normalizeTravelDetails(value) {
  const details = tripDetails(object(value, 'trip details'));
  dateRange(details.startDate, details.endDate);
  return details;
}

const googleIdPattern = /^[A-Za-z0-9_-]{1,200}$/;

function scheduledActivity(value) {
  const activity = object(value, 'activity details');
  const category = activity.category ?? '';
  if (category !== '' && !categories.includes(category)) {
    invalid('Choose a valid activity category.');
  }
  const time = text(activity.time, 'Activity time', 5, true);
  if (time && !/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) invalid('Enter the activity time in HH:mm format.');
  const googlePlaceId = typeof activity.googlePlaceId === 'string' && googleIdPattern.test(activity.googlePlaceId)
    ? activity.googlePlaceId : '';
  const { lat, lon } = activity.location ?? {};
  const location = Number.isFinite(lat) && Math.abs(lat) <= 90 && Number.isFinite(lon) && Math.abs(lon) <= 180
    ? { lat, lon }
    : undefined;
  return {
    name: googlePlaceId ? 'Google Maps stop' : text(activity.name, 'Activity name', 100),
    category,
    cost: money(activity.cost, 'Activity cost', MAX_TRIP_COST),
    time,
    ...(googlePlaceId ? { googlePlaceId } : location && { location }),
    ...(activity.aiSuggested === true && !googlePlaceId && { aiSuggested: true }),
  };
}

export function normalizeTrip(value, destination) {
  const input = object(value, 'trip details');
  const trip = tripDetails(input, destination);
  const dates = dateRange(trip.startDate, trip.endDate);
  const costs = object(input.costs, 'trip costs');
  if (!Array.isArray(input.days) || input.days.length !== dates.length) {
    invalid('Include one itinerary day for each travel date.');
  }

  const days = new Map();
  for (const value of input.days) {
    const day = object(value, 'itinerary day');
    if (!dates.includes(day.date) || days.has(day.date)) invalid('Each itinerary day must match a different travel date.');
    if (!Array.isArray(day.activities) || day.activities.length > MAX_DAY_ACTIVITIES) {
      invalid(`A day can have up to ${MAX_DAY_ACTIVITIES} activities.`);
    }
    days.set(day.date, { date: day.date, activities: day.activities.map(scheduledActivity) });
  }

  return {
    ...trip,
    costs: {
      accommodation: money(costs.accommodation, 'Accommodation cost', MAX_TRIP_COST),
      food: money(costs.food, 'Food cost', MAX_TRIP_COST),
      transportation: money(costs.transportation, 'Transportation cost', MAX_TRIP_COST),
    },
    days: dates.map(date => days.get(date)),
  };
}

export function budgetTotals(costs, days, budget) {
  const accommodation = cents(costs?.accommodation);
  const food = cents(costs?.food);
  const transportation = cents(costs?.transportation);
  const activities = (days ?? []).reduce((sum, day) => {
    return sum + (day.activities ?? []).reduce((daySum, activity) => daySum + cents(activity.cost), 0);
  }, 0);
  const total = accommodation + food + transportation + activities;

  return {
    accommodation: accommodation / 100,
    food: food / 100,
    transportation: transportation / 100,
    activities: activities / 100,
    total: total / 100,
    remaining: (cents(budget) - total) / 100,
  };
}

export function generateTrip(value, destination, options = {}) {
  const input = object(value, 'trip details');
  if (!destination) invalid('Choose an available destination.');
  const trip = tripDetails(input, destination);
  const days = dateRange(trip.startDate, trip.endDate).map(date => ({ date, activities: [] }));
  const personDays = trip.travelers * days.length;
  const roomNights = Math.ceil(trip.travelers / 2) * (days.length - 1);
  const costs = {
    accommodation: cents(destination.accommodation) * roomNights / 100,
    food: cents(destination.food) * personDays / 100,
    transportation: cents(destination.transportation) * personDays / 100,
  };
  const preferred = new Set(trip.preferences);
  const available = destination.activities ?? [];
  const activities = [
    ...available.filter(activity => preferred.has(activity.category)),
    ...available.filter(activity => !preferred.has(activity.category)),
  ];
  if (options.priority) activities.sort((a, b) => (b.category === options.priority) - (a.category === options.priority));
  const mapped = trip.destinationId === null;
  const times = (mapped ? ['09:30', '12:30', '15:30'] : ['09:00', '14:00']).slice(0, options.stopsPerDay ?? 3);
  if (mapped) {
    const selected = activities.splice(0, days.length * times.length);
    activities.length = 0;
    const plannedDays = Math.min(days.length, selected.length);
    const count = selected.length;
    while (selected.length) {
      const previous = activities.at(-1)?.location;
      const distance = ({ location }) => location ? (location.lat - previous.lat) ** 2 +
        ((location.lon - previous.lon) * Math.cos(previous.lat * Math.PI / 180)) ** 2 : Infinity;
      const sameDay = Math.floor(activities.length * plannedDays / count) === Math.floor((activities.length - 1) * plannedDays / count);
      const index = previous && sameDay
        ? selected.reduce((best, stop, index) => distance(stop) < distance(selected[best]) ? index : best, 0)
        : 0;
      activities.push(selected.splice(index, 1)[0]);
    }
  }
  const usedNames = new Set();
  let remaining = Math.max(0, cents(trip.budget) - cents(budgetTotals(costs, days, trip.budget).total));
  let scheduled = 0;

  for (const activity of activities) {
    if (scheduled === days.length * times.length) break;
    const name = activity.name.trim().toLowerCase();
    const activityCost = cents(activity.cost) * trip.travelers;
    if (activityCost > remaining || usedNames.has(name)) continue;

    const plannedDays = Math.min(days.length, activities.length);
    const day = days[mapped ? Math.floor(scheduled * plannedDays / activities.length) : scheduled % days.length];
    day.activities.push({
      name: activity.name,
      category: activity.category,
      cost: activityCost / 100,
      time: times[mapped ? day.activities.length : Math.floor(scheduled / days.length)],
      ...(activity.googlePlaceId && { googlePlaceId: activity.googlePlaceId }),
      ...(activity.aiSuggested && { aiSuggested: true }),
      ...(activity.attributions?.length && { attributions: activity.attributions }),
      ...(Number.isFinite(activity.location?.lat) && Number.isFinite(activity.location?.lon) && { location: activity.location }),
    });
    remaining -= activityCost;
    usedNames.add(name);
    scheduled += 1;
  }

  return { ...trip, costs, days };
}
