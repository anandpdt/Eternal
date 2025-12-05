Local Inventory — Live-update (Tailwind UI)

Structure:
- server/       : SSE server (node + chokidar)
- react-app/    : React + Tailwind frontend
- qr_data/      : Folder to store QR JSON files (sample provided)

Quick start (on the machine hosting qr_data and server):
1. Start server:
   cd server
   npm install
   DATA_FOLDER=/mnt/data/local_inventory_full_tailwind/qr_data PORT=5000 node server-sse.js

2. Start React app:
   cd react-app
   npm install
   npm start

Notes:
- If React is served from a different machine, change fetch URL in src/App.jsx from http://localhost:5000 to http://<server-ip>:5000
- Tailwind build requires postcss/tailwind. The package.json includes dev dependencies; run npm install in react-app before starting.
