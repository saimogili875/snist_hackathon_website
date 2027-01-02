-- Update final event fees and official WhatsApp community URL across existing databases
UPDATE "events" SET "fee_paise" = 199900 WHERE "type" = 'HACKATHON';
UPDATE "events" SET "fee_paise" = 19900 WHERE "type" = 'IDEATHON';
UPDATE "events" SET "fee_paise" = 0 WHERE "type" = 'PODCAST';
UPDATE "events" SET "whatsapp_community_url" = 'https://chat.whatsapp.com/HTtmwQfmGbjDG4qk9C4M2K?s=cl&p=i&iam=2';
