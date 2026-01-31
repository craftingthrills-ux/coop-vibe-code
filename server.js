const http = require('http');
const fs = require('fs');
const path = require('path');
const { WebSocketServer } = require('ws');

const PORT = process.env.PORT || 3000;

// Simple static file server
const mimeTypes = {
  '.html': 'text/html',
  '.css': 'text/css',
  '.js': 'application/javascript',
  '.json': 'application/json',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
};

const server = http.createServer((req, res) => {
  let filePath = path.join(__dirname, 'public', req.url === '/' ? 'index.html' : req.url);
  const ext = path.extname(filePath);
  const contentType = mimeTypes[ext] || 'application/octet-stream';

  fs.readFile(filePath, (err, data) => {
    if (err) {
      res.writeHead(404);
      res.end('Not found');
      return;
    }
    res.writeHead(200, { 'Content-Type': contentType });
    res.end(data);
  });
});

// WebSocket server for real-time collaboration
const wss = new WebSocketServer({ server });

const players = new Map();
const colors = ['#ff6b6b', '#4ecdc4', '#45b7d1', '#f7dc6f', '#bb8fce', '#82e0aa', '#f0b27a', '#aed6f1'];
let colorIndex = 0;

function broadcast(data, excludeId) {
  const msg = JSON.stringify(data);
  wss.clients.forEach(client => {
    if (client.readyState === 1 && client.playerId !== excludeId) {
      client.send(msg);
    }
  });
}

function broadcastAll(data) {
  const msg = JSON.stringify(data);
  wss.clients.forEach(client => {
    if (client.readyState === 1) client.send(msg);
  });
}

wss.on('connection', (ws) => {
  const playerId = 'player-' + Math.random().toString(36).substr(2, 6);
  const color = colors[colorIndex % colors.length];
  colorIndex++;

  ws.playerId = playerId;
  players.set(playerId, {
    id: playerId,
    name: 'Player ' + players.size,
    color,
    code: '// Start coding...\n',
    cursorLine: 0,
    cursorCol: 0,
    status: 'active',
    language: 'javascript',
  });

  // Send the new player their identity + all existing players
  ws.send(JSON.stringify({
    type: 'init',
    playerId,
    player: players.get(playerId),
    players: Object.fromEntries(players),
  }));

  // Tell everyone else about the new player
  broadcast({ type: 'player-join', player: players.get(playerId) }, playerId);

  ws.on('message', (raw) => {
    let msg;
    try { msg = JSON.parse(raw); } catch { return; }

    const player = players.get(playerId);
    if (!player) return;

    switch (msg.type) {
      case 'code-update':
        player.code = msg.code;
        player.cursorLine = msg.cursorLine || 0;
        player.cursorCol = msg.cursorCol || 0;
        player.status = 'typing';
        broadcast({ type: 'code-update', playerId, code: msg.code, cursorLine: msg.cursorLine, cursorCol: msg.cursorCol }, playerId);
        // Reset status after idle
        clearTimeout(player._idleTimer);
        player._idleTimer = setTimeout(() => {
          player.status = 'active';
          broadcast({ type: 'status-update', playerId, status: 'active' });
        }, 2000);
        break;

      case 'set-name':
        player.name = msg.name.slice(0, 20);
        broadcastAll({ type: 'name-update', playerId, name: player.name });
        break;

      case 'set-language':
        player.language = msg.language;
        broadcastAll({ type: 'language-update', playerId, language: player.language });
        break;

      case 'chat':
        broadcastAll({ type: 'chat', playerId, name: player.name, color: player.color, text: msg.text.slice(0, 500) });
        break;

      case 'run-code':
        broadcastAll({ type: 'console-output', playerId, name: player.name, color: player.color, output: msg.output });
        break;

      case 'cursor-move':
        player.cursorLine = msg.cursorLine;
        player.cursorCol = msg.cursorCol;
        broadcast({ type: 'cursor-move', playerId, cursorLine: msg.cursorLine, cursorCol: msg.cursorCol }, playerId);
        break;
    }
  });

  ws.on('close', () => {
    const player = players.get(playerId);
    players.delete(playerId);
    broadcast({ type: 'player-leave', playerId, name: player?.name });
  });
});

server.listen(PORT, () => {
  console.log(`\n  🎮 Coop Vibe Code Server`);
  console.log(`  ========================`);
  console.log(`  Local:   http://localhost:${PORT}`);
  console.log(`  Share this URL with friends on your network!\n`);
});
