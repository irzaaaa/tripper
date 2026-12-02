import { randomBytes } from 'node:crypto';
import { Router } from 'express';
import { rateLimit } from 'express-rate-limit';
import { readUser, requireAdmin, requireUser } from './auth.js';
import { fail, objectId, requestBody } from './http.js';
import { SiteFeedback } from './models.js';
import { feedbackCategories, feedbackFeatures, feedbackStatuses, surveyChoices } from './feedback-options.js';

export const feedback = Router();
const submitLimit = rateLimit({ windowMs: 15 * 60_000, limit: 8, message: { message: 'Too many submissions. Try again later.' } });
const analyzeLimit = rateLimit({ windowMs: 60_000, limit: 5, message: { message: 'Too many analysis requests. Try again in a minute.' } });
const validScore = score => Number.isInteger(score) && score >= 1 && score <= 5;

function textField(value, label, limit) {
  if (value === undefined) return '';
  if (typeof value !== 'string' || value.length > limit) fail(400, label + ' must be at most ' + limit + ' characters.');
  return value.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '').trim();
}

function safeCase(row) {
  const { _id, trackingId, topic, message, rating, bookingScore, status, events, createdAt, updatedAt,
    featureRatings, answers, reaction, seenVersion, notificationVersion, email, usedFor, ease, bookingStatus } = row;
  return { id: _id, trackingId, topic, message, rating, bookingScore, status: status || 'Submitted',
    events: events || [], createdAt, updatedAt, featureRatings, answers, reaction, email, usedFor, ease, bookingStatus,
    unread: (notificationVersion || 0) > (seenVersion || 0), notificationVersion: notificationVersion || 0 };
}

feedback.post('/', submitLimit, async (req, res) => {
  const body = requestBody(req);
  if (!feedbackCategories.includes(body.topic) || !validScore(body.rating)) fail(400, 'Choose a feedback category and website rating.');
  const email = textField(body.email, 'Email', 254);
  if (email && !/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(email)) fail(400, 'Enter a valid email address.');
  const message = textField(body.message, 'Comments', 2000);
  const reaction = textField(body.reaction, 'Follow-up', 1000);
  if (body.topic !== 'General feedback' && !message && !reaction) fail(400, 'Write a short description of your feedback.');
  const selections = body.features ?? [];
  if (!Array.isArray(selections) || selections.some(key => typeof key !== 'string' || !Object.hasOwn(feedbackFeatures, key)) ||
      new Set(selections).size !== selections.length) fail(400, 'Choose valid website features.');
  const featureRatings = {};
  const answers = {};
  for (const key of selections) {
    const score = body.featureRatings?.[key];
    if (!validScore(score)) fail(400, 'Rate each selected feature or remove it from your selection.');
    featureRatings[key] = score;
    for (const [question] of feedbackFeatures[key].questions) {
      const answer = body.answers?.[question];
      if (!surveyChoices.includes(answer)) fail(400, 'Answer the questions for each selected feature.');
      answers[question] = answer;
    }
  }
  const bookingScore = body.bookingScore;
  if (bookingScore !== undefined && (!selections.includes('booking') ||
      !Number.isInteger(bookingScore) || bookingScore < 1 || bookingScore > 10)) fail(400, 'Rate booking from 1 to 10.');
  const user = body.anonymous === true ? null : await readUser(req);
  const row = await SiteFeedback.create({
    topic: body.topic, rating: body.rating, email, message, reaction, featureRatings, answers, bookingScore,
    user: user?._id, trackingId: 'TC-' + randomBytes(7).toString('hex').toUpperCase(),
  });
  res.status(201).json({ trackingId: row.trackingId, linked: Boolean(user) });
});

feedback.get('/mine', requireUser, async (req, res) => {
  const rows = await SiteFeedback.find({ user: req.user._id }).sort({ updatedAt: -1 }).lean();
  res.json({ entries: rows.map(safeCase) });
});

feedback.get('/notifications', requireUser, async (req, res) => {
  const unread = await SiteFeedback.countDocuments({
    user: req.user._id, $expr: { $gt: ['$notificationVersion', { $ifNull: ['$seenVersion', 0] }] },
  });
  res.json({ unread });
});

feedback.post('/mine/:id/seen', requireUser, async (req, res) => {
  const { version } = requestBody(req);
  if (!Number.isSafeInteger(version) || version < 0) fail(400, 'Invalid notification version.');
  const row = await SiteFeedback.findOneAndUpdate({
    _id: objectId(req.params.id), user: req.user._id, notificationVersion: { $gte: version },
  }, { $max: { seenVersion: version } }, { new: true, timestamps: false }).lean();
  if (!row) fail(404, 'Feedback thread not found.');
  res.json(safeCase(row));
});

feedback.post('/mine/:id/reply', requireUser, submitLimit, async (req, res) => {
  const text = textField(requestBody(req).text, 'Reply', 1500);
  if (!text) fail(400, 'Enter a reply.');
  const row = await SiteFeedback.findOneAndUpdate({ _id: objectId(req.params.id), user: req.user._id }, {
    $push: { events: { actor: 'traveller', text, sentAt: new Date() } },
  }, { new: true }).lean();
  if (!row) fail(404, 'Feedback thread not found.');
  res.json(safeCase(row));
});

function filters(query) {
  const match = {};
  const date = value => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) && Number.isFinite(Date.parse(value));
  if (date(query.from)) match.createdAt = { $gte: new Date(query.from) };
  if (date(query.to)) match.createdAt = { ...match.createdAt, $lt: new Date(Date.parse(query.to) + 86400000) };
  if (feedbackCategories.includes(query.topic)) {
    const legacy = {
      'General feedback': ['Website survey', 'General feedback'], Complaint: ['Complaint', 'Report a problem'],
      Suggestion: ['Suggestion', 'Improvement idea'], Question: ['Question'],
    };
    match.topic = { $in: legacy[query.topic] };
  }
  if (validScore(Number(query.rating))) match.rating = Number(query.rating);
  if (typeof query.feature === 'string' && Object.hasOwn(feedbackFeatures, query.feature)) {
    match['featureRatings.' + query.feature] = { $exists: true };
  }
  if (feedbackStatuses.includes(query.status)) match.status = query.status === 'Submitted'
    ? { $in: [null, 'Submitted'] } : query.status;
  return match;
}

feedback.get('/admin', requireUser, requireAdmin, async (req, res) => {
  const match = filters(req.query);
  const page = Math.max(1, Math.min(100000, Number.parseInt(req.query.page, 10) || 1));
  const [entries, count] = await Promise.all([
    SiteFeedback.find(match).sort({ updatedAt: -1, _id: -1 }).skip((page - 1) * 30).limit(30).lean(),
    SiteFeedback.countDocuments(match),
  ]);
  res.json({ entries: entries.map(safeCase), count });
});

feedback.patch('/admin/:id', requireUser, requireAdmin, async (req, res) => {
  const body = requestBody(req);
  const text = textField(body.text, 'Response', 1500);
  if (!feedbackStatuses.includes(body.status)) fail(400, 'Choose a valid status.');
  const filter = { _id: objectId(req.params.id) };
  const before = await SiteFeedback.findOne(filter).select('status').lean();
  if (!before) fail(404, 'Feedback thread not found.');
  const statusChanged = body.status !== (before.status || 'Submitted');
  if (!text && !statusChanged) fail(400, 'Change the status or enter a response.');
  const row = await SiteFeedback.findOneAndUpdate({ ...filter, status: before.status ?? null }, {
    $set: { status: body.status },
    $push: { events: { actor: 'admin', text, status: statusChanged ? body.status : undefined, sentAt: new Date() } },
    $inc: { notificationVersion: 1 },
  }, { new: true }).lean();
  if (!row) fail(409, 'This thread changed. Reload and try again.');
  res.json(safeCase(row));
});

const problemPatterns = {
  'Booking or payment': /\b(book\w*|payments?|checkout|refund\w*|charg\w*)\b/i,
  'Slow or failed requests': /\b(slow\w*|load\w*|error\w*|crash\w*|timeout\w*)\b/i,
  'Sign-in and account access': /\b(login|sign[ -]?in|password|account\w*)\b/i,
  'Itinerary or budget quality': /\b(itinerar\w*|budget\w*|unrealistic|expensive)\b/i,
  'Mismatched recommendations': /\b(recommend\w*|irrelevant|chatbot|match\w*)\b/i,
};

async function stats(match) {
  const sums = Object.fromEntries(Object.keys(feedbackFeatures).map(key => [key, { sum: 0, count: 0 }]));
  const sentiment = { positive: 0, neutral: 0, negative: 0 };
  const problems = {};
  const trends = new Map();
  let total = 0, ratingSum = 0, rated = 0, pending = 0, resolved = 0;
  for await (const row of SiteFeedback.find(match)
    .select('topic status rating featureRatings answers reaction message createdAt').lean().cursor()) {
    total++;
    const month = row.createdAt?.toISOString().slice(0, 7);
    if (month) trends.set(month, (trends.get(month) || 0) + 1);
    if (validScore(row.rating)) {
      ratingSum += row.rating;
      rated++;
      sentiment[row.rating > 3 ? 'positive' : row.rating === 3 ? 'neutral' : 'negative']++;
    }
    const complaint = ['Complaint', 'Report a problem'].includes(row.topic);
    if (complaint) row.status === 'Resolved' ? resolved++ : pending++;
    const flags = new Set();
    for (const [key, feature] of Object.entries(feedbackFeatures)) {
      const score = row.featureRatings?.[key];
      if (validScore(score)) {
        sums[key].sum += score;
        sums[key].count++;
      }
      if ((validScore(score) && score <= 2) || feature.questions.some(([question]) => row.answers?.[question] === 'No')) flags.add(feature.name);
    }
    if (complaint || (validScore(row.rating) && row.rating <= 2)) {
      const description = [row.message, row.reaction].join(' ');
      for (const [problem, pattern] of Object.entries(problemPatterns)) if (pattern.test(description)) flags.add(problem);
      if (complaint && !flags.size) flags.add('Other complaint');
    }
    for (const problem of flags) problems[problem] = (problems[problem] || 0) + 1;
  }
  const featureAverages = Object.entries(sums).map(([key, { sum, count }]) => ({
    key, name: feedbackFeatures[key].name, count, average: count ? sum / count : null,
  }));
  return {
    total, average: rated ? ratingSum / rated : null, rated, sentiment, featureAverages, pending, resolved,
    resolutionRate: pending + resolved ? 100 * resolved / (resolved + pending) : null,
    problems: Object.entries(problems).sort((a, b) => b[1] - a[1]),
    appreciated: featureAverages.filter(feature => feature.average >= 4).sort((a, b) => b.average - a.average || b.count - a.count),
    trends: [...trends].sort(([a], [b]) => a.localeCompare(b)),
  };
}

feedback.get('/analytics', requireUser, requireAdmin, async (req, res) => res.json(await stats(filters(req.query))));

const problemActions = {
  'Booking or payment': 'Test the booking handoff and make the external provider and next step clearer.',
  'Slow or failed requests': 'Measure response times and reproduce the affected requests before changing retry behavior.',
  'Sign-in and account access': 'Test sign-in and session recovery on desktop and mobile.',
  'Itinerary or budget quality': 'Compare generated travel times and cost estimates against completed-trip examples.',
  'Mismatched recommendations': 'Check answers and matches against the travel preferences users entered.',
  'Other complaint': 'Review the individual complaint threads for a shared cause.',
};

feedback.get('/analysis', requireUser, requireAdmin, analyzeLimit, async (req, res) => {
  const data = await stats(filters(req.query));
  const top = data.problems.slice(0, 3);
  const summary = !data.total ? 'No submissions match these filters.' : top.length
    ? top.map(([name, count]) => name + ' was flagged in ' + count + ' submission' + (count === 1 ? '' : 's') + '.').join(' ') +
      ' ' + (problemActions[top[0][0]] || 'Walk through ' + top[0][0] + ' to reproduce the reported issues and review the relevant survey answers.')
    : 'No recurring issues were identified by the survey answers and complaint categories.';
  const { CLOUDFLARE_ACCOUNT_ID, CLOUDFLARE_AI_TOKEN, CLOUDFLARE_AI_MODEL } = process.env;
  if (data.total && CLOUDFLARE_ACCOUNT_ID && CLOUDFLARE_AI_TOKEN) {
    try {
      const response = await fetch('https://api.cloudflare.com/client/v4/accounts/' + encodeURIComponent(CLOUDFLARE_ACCOUNT_ID) + '/ai/v1/chat/completions', {
        method: 'POST', signal: AbortSignal.timeout(12000),
        headers: { Authorization: 'Bearer ' + CLOUDFLARE_AI_TOKEN, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          model: CLOUDFLARE_AI_MODEL || '@cf/meta/llama-3.1-8b-instruct-fast', max_tokens: 300,
          messages: [
            { role: 'system', content: 'Summarize recurring problems and suggest specific improvements using only these aggregate feedback statistics. State when evidence is limited. Use plain text.' },
            { role: 'user', content: JSON.stringify(data) },
          ],
        }),
      });
      if (response.ok) {
        const reply = (await response.json()).choices?.[0]?.message?.content;
        if (typeof reply === 'string' && reply.trim()) return res.json({ mode: 'AI summary', summary: reply.trim() });
      }
    } catch {
      // Summary remains available from local statistics.
    }
  }
  res.json({ mode: 'Rule-based summary', summary });
});
