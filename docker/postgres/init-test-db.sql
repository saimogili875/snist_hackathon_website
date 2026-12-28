-- Automatically create an isolated test database for Vitest integration tests.
SELECT 'CREATE DATABASE navasrushti_test'
WHERE NOT EXISTS (SELECT FROM pg_database WHERE datname = 'navasrushti_test')\gexec
