// === COOP VIBE CODE — Client ===

const $ = (sel) => document.querySelector(sel);
const $$ = (sel) => document.querySelectorAll(sel);

// State
let ws = null;
let myId = null;
let myPlayer = null;
const players = {};
let expandedFriend = null;

// === LOBBY ===

const lobbyEl = $('#lobby');
const appEl = $('#app');
const nameInput = $('#player-name');
const joinBtn = $('#join-btn');

joinBtn.addEventListener('click', joinSession);
nameInput.addEventListener('keydown', (e) => { if (e.key === 'Enter') joinSession(); });

function joinSession() {
  const name = nameInput.value.trim() || 'Anonymous';
  connectWebSocket(name);
}

// === WEBSOCKET ===

function connectWebSocket(name) {
  const proto = location.protocol === 'https:' ? 'wss:' : 'ws:';
  ws = new WebSocket(`${proto}//${location.host}`);

  ws.onopen = () => {
    // We'll set our name once we get the init message
    ws._pendingName = name;
  };

  ws.onmessage = (e) => {
    const msg = JSON.parse(e.data);
    handleMessage(msg);
  };

  ws.onclose = () => {
    // Reconnect after delay
    setTimeout(() => connectWebSocket(name), 2000);
  };
}

function send(data) {
  if (ws && ws.readyState === 1) ws.send(JSON.stringify(data));
}

// === MESSAGE HANDLER ===

function handleMessage(msg) {
  switch (msg.type) {
    case 'init':
      myId = msg.playerId;
      myPlayer = msg.player;

      // Set name
      if (ws._pendingName) {
        send({ type: 'set-name', name: ws._pendingName });
        myPlayer.name = ws._pendingName;
      }

      // Load all existing players
      for (const [id, p] of Object.entries(msg.players)) {
        players[id] = p;
      }

      // Transition to app
      lobbyEl.classList.add('hidden');
      appEl.classList.remove('hidden');
      initEditor();
      updateRoster();
      updateFriendPanels();
      break;

    case 'player-join':
      players[msg.player.id] = msg.player;
      updateRoster();
      updateFriendPanels();
      addChatSystem(`${msg.player.name} joined the session`);
      break;

    case 'player-leave':
      delete players[msg.playerId];
      updateRoster();
      updateFriendPanels();
      addChatSystem(`${msg.name || 'Someone'} left the session`);
      break;

    case 'code-update':
      if (players[msg.playerId]) {
        players[msg.playerId].code = msg.code;
        players[msg.playerId].cursorLine = msg.cursorLine;
        players[msg.playerId].cursorCol = msg.cursorCol;
        players[msg.playerId].status = 'typing';
        updateFriendCode(msg.playerId);
        updateRosterStatus(msg.playerId, 'typing');
      }
      break;

    case 'status-update':
      if (players[msg.playerId]) {
        players[msg.playerId].status = msg.status;
        updateRosterStatus(msg.playerId, msg.status);
        updateFriendPanelStatus(msg.playerId, msg.status);
      }
      break;

    case 'name-update':
      if (players[msg.playerId]) {
        players[msg.playerId].name = msg.name;
        if (msg.playerId === myId) myPlayer.name = msg.name;
        updateRoster();
        updateFriendPanels();
      }
      break;

    case 'language-update':
      if (players[msg.playerId]) {
        players[msg.playerId].language = msg.language;
        updateFriendPanels();
      }
      break;

    case 'cursor-move':
      if (players[msg.playerId]) {
        players[msg.playerId].cursorLine = msg.cursorLine;
        players[msg.playerId].cursorCol = msg.cursorCol;
      }
      break;

    case 'chat':
      addChatMessage(msg.name, msg.color, msg.text);
      break;

    case 'console-output':
      addConsoleOutput(msg.name, msg.color, msg.output);
      break;
  }
}

// === EDITOR ===

const mainEditor = $('#main-editor');
const lineNumbers = $('#main-line-numbers');
let editorInitialized = false;

function initEditor() {
  if (editorInitialized) return;
  editorInitialized = true;

  // Set initial state
  mainEditor.value = myPlayer.code || '// Start vibing...\n';
  $('#my-dot').style.background = myPlayer.color;
  $('#my-name').textContent = myPlayer.name;
  $('#my-language').textContent = myPlayer.language;

  updateLineNumbers();

  // Code change handler (debounced broadcast)
  let sendTimer;
  mainEditor.addEventListener('input', () => {
    updateLineNumbers();
    clearTimeout(sendTimer);
    sendTimer = setTimeout(() => {
      const pos = getCursorPosition();
      send({ type: 'code-update', code: mainEditor.value, cursorLine: pos.line, cursorCol: pos.col });
    }, 50);
  });

  // Tab key support
  mainEditor.addEventListener('keydown', (e) => {
    if (e.key === 'Tab') {
      e.preventDefault();
      const start = mainEditor.selectionStart;
      const end = mainEditor.selectionEnd;
      mainEditor.value = mainEditor.value.substring(0, start) + '  ' + mainEditor.value.substring(end);
      mainEditor.selectionStart = mainEditor.selectionEnd = start + 2;
      mainEditor.dispatchEvent(new Event('input'));
    }

    // Ctrl+Enter to run
    if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
      e.preventDefault();
      runCode();
    }
  });

  // Cursor position tracking
  mainEditor.addEventListener('click', broadcastCursor);
  mainEditor.addEventListener('keyup', broadcastCursor);

  // Scroll sync for line numbers
  mainEditor.addEventListener('scroll', () => {
    lineNumbers.scrollTop = mainEditor.scrollTop;
  });

  // Language select
  $('#language-select').addEventListener('change', (e) => {
    const lang = e.target.value;
    myPlayer.language = lang;
    $('#my-language').textContent = lang;
    send({ type: 'set-language', language: lang });
  });

  // Run button
  $('#run-btn').addEventListener('click', runCode);

  // Clear console
  $('#clear-console').addEventListener('click', () => {
    $('#console-output').innerHTML = '';
  });

  // Chat
  $('#chat-input').addEventListener('keydown', (e) => {
    if (e.key === 'Enter') sendChat();
  });
  $('#chat-send').addEventListener('click', sendChat);
}

function getCursorPosition() {
  const text = mainEditor.value.substring(0, mainEditor.selectionStart);
  const lines = text.split('\n');
  return { line: lines.length - 1, col: lines[lines.length - 1].length };
}

function broadcastCursor() {
  const pos = getCursorPosition();
  send({ type: 'cursor-move', cursorLine: pos.line, cursorCol: pos.col });
}

function updateLineNumbers() {
  const lines = mainEditor.value.split('\n').length;
  let html = '';
  for (let i = 1; i <= lines; i++) {
    html += i + '\n';
  }
  lineNumbers.textContent = html;
}

// === CODE RUNNER ===

function runCode() {
  const code = mainEditor.value;
  const lang = myPlayer.language;
  let output;

  if (lang === 'javascript' || lang === 'typescript') {
    try {
      // Capture console.log output
      const logs = [];
      const fakeConsole = {
        log: (...args) => logs.push(args.map(a => typeof a === 'object' ? JSON.stringify(a, null, 2) : String(a)).join(' ')),
        error: (...args) => logs.push('[ERROR] ' + args.map(String).join(' ')),
        warn: (...args) => logs.push('[WARN] ' + args.map(String).join(' ')),
      };

      const fn = new Function('console', code);
      fn(fakeConsole);
      output = logs.join('\n') || '(no output)';
    } catch (err) {
      output = `Error: ${err.message}`;
    }
  } else {
    output = `[${lang}] Code execution preview not available for this language.\n\n--- Source ---\n${code}`;
  }

  // Show locally
  addConsoleOutput(myPlayer.name, myPlayer.color, output);
  // Broadcast
  send({ type: 'run-code', output });
}

// === ROSTER ===

function updateRoster() {
  const roster = $('#player-roster');
  roster.innerHTML = '';

  for (const [id, p] of Object.entries(players)) {
    const el = document.createElement('div');
    el.className = `roster-player ${id === myId ? 'is-you' : ''} ${p.status || 'active'}`;
    el.dataset.id = id;
    el.innerHTML = `
      <span class="roster-dot" style="background:${p.color}"></span>
      <span>${escapeHtml(p.name)}${id === myId ? ' (you)' : ''}</span>
      <span class="roster-status"></span>
    `;
    roster.appendChild(el);
  }
}

function updateRosterStatus(playerId, status) {
  const el = $(`.roster-player[data-id="${playerId}"]`);
  if (el) {
    el.className = `roster-player ${playerId === myId ? 'is-you' : ''} ${status}`;
  }
}

// === FRIEND PANELS ===

function updateFriendPanels() {
  const strip = $('#friends-strip');
  const friendIds = Object.keys(players).filter(id => id !== myId);

  if (friendIds.length === 0) {
    strip.innerHTML = `
      <div class="friends-empty">
        <p>Waiting for friends to join...</p>
        <p class="hint">Share the server URL</p>
      </div>`;
    return;
  }

  strip.innerHTML = '';
  for (const id of friendIds) {
    const p = players[id];
    const panel = document.createElement('div');
    panel.className = `friend-panel ${p.status === 'typing' ? 'typing' : ''}`;
    panel.dataset.id = id;
    if (expandedFriend === id) panel.classList.add('expanded');

    panel.innerHTML = `
      <div class="panel-header">
        <span class="panel-player-dot" style="background:${p.color}"></span>
        <span class="panel-player-name">${escapeHtml(p.name)}</span>
        <span class="panel-badge">${expandedFriend === id ? 'SPECTATING' : 'CLICK TO EXPAND'}</span>
        <span class="panel-language">${p.language || 'javascript'}</span>
      </div>
      <div class="friend-code-wrap">
        <pre class="friend-code" id="friend-code-${id}">${highlightCode(p.code || '', p.cursorLine, p.cursorCol, p.color)}</pre>
      </div>`;

    panel.addEventListener('click', () => toggleExpand(id));
    strip.appendChild(panel);
  }
}

function updateFriendCode(playerId) {
  const codeEl = $(`#friend-code-${playerId}`);
  if (!codeEl) return;
  const p = players[playerId];
  codeEl.innerHTML = highlightCode(p.code || '', p.cursorLine, p.cursorCol, p.color);
}

function updateFriendPanelStatus(playerId, status) {
  const panel = $(`.friend-panel[data-id="${playerId}"]`);
  if (panel) {
    panel.classList.toggle('typing', status === 'typing');
  }
}

function toggleExpand(id) {
  if (expandedFriend === id) {
    expandedFriend = null;
  } else {
    expandedFriend = id;
  }
  updateFriendPanels();
}

function highlightCode(code, cursorLine, cursorCol, color) {
  const lines = code.split('\n');
  let result = '';
  for (let i = 0; i < lines.length; i++) {
    let line = escapeHtml(lines[i]);
    if (i === cursorLine) {
      // Insert cursor indicator
      const before = escapeHtml(lines[i].substring(0, cursorCol));
      const after = escapeHtml(lines[i].substring(cursorCol));
      line = `${before}<span class="friend-cursor" style="background:${color}"></span>${after}`;
    }
    result += line + '\n';
  }
  return result;
}

// === CONSOLE ===

function addConsoleOutput(name, color, output) {
  const el = document.createElement('div');
  el.className = 'console-line';
  el.innerHTML = `<span class="console-name" style="color:${color}">${escapeHtml(name)}:</span>${escapeHtml(output)}`;
  $('#console-output').appendChild(el);
  $('#console-output').scrollTop = $('#console-output').scrollHeight;
}

// === CHAT ===

function sendChat() {
  const input = $('#chat-input');
  const text = input.value.trim();
  if (!text) return;
  send({ type: 'chat', text });
  input.value = '';
}

function addChatMessage(name, color, text) {
  const el = document.createElement('div');
  el.className = 'chat-msg';
  el.innerHTML = `<span class="chat-name" style="color:${color}">${escapeHtml(name)}</span><span class="chat-text">${escapeHtml(text)}</span>`;
  $('#chat-messages').appendChild(el);
  $('#chat-messages').scrollTop = $('#chat-messages').scrollHeight;
}

function addChatSystem(text) {
  const el = document.createElement('div');
  el.className = 'chat-msg system-msg';
  el.textContent = text;
  $('#chat-messages').appendChild(el);
  $('#chat-messages').scrollTop = $('#chat-messages').scrollHeight;
}

// === UTILS ===

function escapeHtml(str) {
  const div = document.createElement('div');
  div.textContent = str;
  return div.innerHTML;
}
