# SSE Server (Local inventory)

Usage:

1. Set DATA_FOLDER environment variable to the folder where JSON files are saved.
   Example: DATA_FOLDER=/home/pi/qr_data

2. Install dependencies and run:

   cd server
   npm install
   DATA_FOLDER=/home/pi/qr_data PORT=5000 node server-sse.js

Endpoints:
- GET /inventory  -> returns an array of all JSON files parsed
- GET /events     -> Server-Sent Events (SSE) stream. Each message is JSON with {event, file, data}

Notes:
- The server uses chokidar to watch the folder and broadcast add/change/remove events.
