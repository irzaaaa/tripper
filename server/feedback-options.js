export const feedbackFeatures = {
  exploration: { name: 'Destination exploration and search', questions: [['search', 'Did you find the destinations you were looking for?']] },
  planner: { name: 'Trip Planner', questions: [['itinerary', 'Was the itinerary realistic and useful?'], ['budget', 'Did it stay within your budget?']] },
  intelligence: { name: 'Travel Intelligence chatbot', questions: [['chatUnderstanding', 'Did the chatbot understand your questions?'], ['chatAdvice', 'Were its recommendations helpful?']] },
  booking: { name: 'Flight and accommodation booking options', questions: [['bookingEase', 'Was the booking process convenient?'], ['bookingSuccess', 'Did you complete a booking with the external provider?']] },
  matching: { name: 'Travel Companion Matching', questions: [['matchingPeople', 'Did you find suitable travellers?'], ['matchingEase', 'Was the matching process helpful?']] },
  tools: { name: 'Travel Tools', questions: [['toolsUseful', 'Did the travel tools help you decide what to do?']] },
  wallet: { name: 'Travel Wallet', questions: [['conversion', 'Was currency conversion useful?'], ['expenses', 'Was expense tracking useful?']] },
  trips: { name: 'My Trips', questions: [['history', 'Did the map, achievements and personal rankings improve My Trips?']] },
  design: { name: 'Overall website design and usability', questions: [['navigation', 'Was the website easy to navigate?']] },
};
export const feedbackCategories = ['General feedback', 'Complaint', 'Question', 'Suggestion'];
export const feedbackStatuses = ['Submitted', 'Under review', 'In progress', 'Resolved'];
export const surveyChoices = ['Yes', 'Partly', 'No', 'Not applicable'];
