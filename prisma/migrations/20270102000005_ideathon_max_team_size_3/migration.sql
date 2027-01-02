-- Update Ideathon maximum team size from 4 to 3 (Hackathon stays 2-4, Podcast stays 1).
UPDATE "events"
SET "max_team_size" = 3
WHERE "type" = 'IDEATHON';
