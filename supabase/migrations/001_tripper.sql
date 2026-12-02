BEGIN;

CREATE SCHEMA IF NOT EXISTS tripper;
REVOKE ALL ON SCHEMA tripper FROM PUBLIC, anon, authenticated;

CREATE TABLE IF NOT EXISTS tripper.documents (
  collection text NOT NULL,
  id text NOT NULL,
  payload jsonb NOT NULL,
  PRIMARY KEY (collection, id),
  CHECK (jsonb_typeof(payload) = 'object' AND (payload ->> '_id') IS NOT DISTINCT FROM id)
);

ALTER TABLE tripper.documents ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE tripper.documents FROM PUBLIC, anon, authenticated;

CREATE UNIQUE INDEX IF NOT EXISTS tripper_unique_email ON tripper.documents ((payload #> '{email}')) WHERE collection = 'users';
CREATE UNIQUE INDEX IF NOT EXISTS tripper_unique_listing_owner ON tripper.documents ((payload #> '{owner}')) WHERE collection = 'companionlistings';
CREATE UNIQUE INDEX IF NOT EXISTS tripper_unique_active_request ON tripper.documents ((payload #> '{activeKey}')) WHERE collection = 'companionrequests' AND (payload #> '{activeKey}') IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS tripper_unique_block ON tripper.documents ((payload #> '{blocker}'), (payload #> '{blocked}')) WHERE collection = 'companionblocks';
CREATE UNIQUE INDEX IF NOT EXISTS tripper_unique_country_review ON tripper.documents ((payload #> '{user}'), (payload #> '{countryCode}')) WHERE collection = 'countryreviews';
CREATE UNIQUE INDEX IF NOT EXISTS tripper_unique_place_review ON tripper.documents ((payload #> '{user}'), (payload #> '{countryCode}'), (payload #> '{placeKey}')) WHERE collection = 'placereviews';
CREATE UNIQUE INDEX IF NOT EXISTS tripper_unique_visit ON tripper.documents ((payload #> '{user}'), (payload #> '{countryCode}'), (payload #> '{cityKey}'), (payload #> '{visitedOn}')) WHERE collection = 'travelvisits';
CREATE UNIQUE INDEX IF NOT EXISTS tripper_unique_ranking ON tripper.documents ((payload #> '{user}'), (payload #> '{countryCode}'), (payload #> '{cityKey}')) WHERE collection = 'travelrankings';
CREATE UNIQUE INDEX IF NOT EXISTS tripper_unique_feedback_tracking ON tripper.documents ((payload #> '{trackingId}')) WHERE collection = 'sitefeedbacks' AND (payload #> '{trackingId}') IS NOT NULL;

CREATE INDEX IF NOT EXISTS tripper_document_owner ON tripper.documents (collection, (payload #> '{owner}'));
CREATE INDEX IF NOT EXISTS tripper_document_user ON tripper.documents (collection, (payload #> '{user}'));
CREATE INDEX IF NOT EXISTS tripper_request_sender ON tripper.documents ((payload #> '{sender}'), (payload #> '{updatedAt}')) WHERE collection = 'companionrequests';
CREATE INDEX IF NOT EXISTS tripper_request_recipient ON tripper.documents ((payload #> '{recipient}'), (payload #> '{updatedAt}')) WHERE collection = 'companionrequests';
CREATE INDEX IF NOT EXISTS tripper_request_message ON tripper.documents ((payload #> '{request}'), id) WHERE collection = 'companionmessages';
CREATE INDEX IF NOT EXISTS tripper_companion_country ON tripper.documents (collection, (payload #> '{destinationCountryCode}'), (payload #> '{endDate}'));
CREATE INDEX IF NOT EXISTS tripper_session_expiry ON tripper.documents ((payload #> '{expiresAt}')) WHERE collection = 'sessions';

COMMIT;
