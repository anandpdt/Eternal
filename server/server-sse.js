// server-sse.js
// Lightweight SSE server that serves /inventory and /events
// Usage: DATA_FOLDER=/full/path/to/qr_data PORT=5000 node server-sse.js

const express = require('express');
const cors = require('cors');
const chokidar = require('chokidar');
const fs = require('fs');
const path = require('path');

const DATA_FOLDER = process.env.DATA_FOLDER || path.join(__dirname, '..', 'qr_data');
const PORT = process.env.PORT || 5000;

const app = express();
app.use(cors());

let clients = [];

function broadcast(data) {
  const str = `data: ${JSON.stringify(data)}\n\n`;
  clients.forEach(c => c.write(str));
}

function readAllItems() {
  try {
    if (!fs.existsSync(DATA_FOLDER)) return [];
    const files = fs.readdirSync(DATA_FOLDER).filter(f => f.toLowerCase().endsWith('.json'));
    const items = files.map(f => {
      try {
        const raw = fs.readFileSync(path.join(DATA_FOLDER, f), 'utf8');
        const parsed = JSON.parse(raw);
        return { id: f, _file: f, ...parsed };
      } catch (e) {
        return null;
      }
    }).filter(Boolean);

    items.forEach(it => {
      if (it.timestamp && typeof it.timestamp === 'number' && String(it.timestamp).length > 12) {
        it.timestamp = Math.floor(it.timestamp / 1000);
      }
    });

    items.sort((a, b) => (b.timestamp || 0) - (a.timestamp || 0));
    return items;
  } catch (e) {
    console.error('Error reading items', e);
    return [];
  }
}

app.get('/inventory', (req, res) => {
  const items = readAllItems();
  res.json(items);
});

app.get('/events', (req, res) => {
  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('Connection', 'keep-alive');
  res.flushHeaders && res.flushHeaders();

  res.write(': connected\n\n');

  clients.push(res);
  console.log('Client connected. Total:', clients.length);

  req.on('close', () => {
    clients = clients.filter(c => c !== res);
    console.log('Client disconnected. Total:', clients.length);
  });
});

if (!fs.existsSync(DATA_FOLDER)) {
  try { fs.mkdirSync(DATA_FOLDER, { recursive: true }); } catch (e) {}
}

const watcher = chokidar.watch(DATA_FOLDER, { ignoreInitial: false, depth: 0 });

watcher.on('add', file => {
  console.log('File added', file);
  try {
    const raw = fs.readFileSync(file, 'utf8');
    const parsed = JSON.parse(raw);
    const payload = { event: 'add', file: path.basename(file), data: parsed };
    broadcast(payload);
  } catch (e) {
    console.warn('Failed to parse added file', file, e.message);
  }
});

watcher.on('change', file => {
  console.log('File changed', file);
  try {
    const raw = fs.readFileSync(file, 'utf8');
    const parsed = JSON.parse(raw);
    const payload = { event: 'change', file: path.basename(file), data: parsed };
    broadcast(payload);
  } catch (e) {
    console.warn('Failed to parse changed file', file, e.message);
  }
});

watcher.on('unlink', file => {
  console.log('File removed', file);
  const payload = { event: 'remove', file: path.basename(file) };
  broadcast(payload);
});

app.listen(PORT, () => {
  console.log(`SSE server listening on http://localhost:${PORT} (serving ${DATA_FOLDER})`);
});
