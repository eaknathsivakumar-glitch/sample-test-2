# Boardly Lite
Needs PostgreSQL and Redis (see docker-compose.yml and .env.example).

    npm ci
    npm run db:migrate
    npm start

Sharing a card emails it through Postmark (MAIL_API_KEY).
