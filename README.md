# TempMail Pro

A production-ready temporary email service demo inspired by temp-mail.org. Includes mailbox creation, auto-refreshing inbox, message detail view, and cleanup of expired messages.

## Features
- Random mailbox generated on load
- Copy and regenerate email
- Auto-refresh inbox every 5 seconds
- Message list and full content view
- Delete messages
- Mailbox + message expiry (24 hours by default)
- Dark/light mode toggle
- Rate limiting, validation, CORS, and webhook token protection

## Tech Stack
- **Frontend:** HTML, CSS, Vanilla JS
- **Backend:** Node.js + Express
- **Database:** SQLite

## Local Setup

```bash
npm install
npm start
```

Open `http://localhost:3000`.

## Environment Variables
Copy `.env.example` to `.env` and adjust as needed.

```bash
PORT=3000
DB_FILE=./temp-mail.db
MAILBOX_DOMAINS=example.com,mailtest.org
MAILBOX_TTL_HOURS=24
WEBHOOK_TOKEN=change-me
CORS_ORIGIN=*
```

## Webhook
Send incoming mail data to the webhook endpoint:

```bash
POST /api/webhook/incoming
Headers: x-webhook-token: <WEBHOOK_TOKEN>
Body: {
  "to": "generated-address@example.com",
  "from": "sender@example.com",
  "subject": "Hello",
  "text": "Hello from webhook",
  "html": "<p>Hello</p>"
}
```

## Folder Structure
```
.
├── db.js
├── server.js
├── package.json
├── public
│   ├── app.js
│   ├── index.html
│   └── styles.css
└── README.md
```
