# coop-vibe-code

Split-screen multiplayer vibe coding — like Halo 3 couch co-op, but for code.

See your friends code in real-time in side-by-side panels. Write together, run together, vibe together.

## Features

- Split-screen layout: your editor is primary, friends' editors stacked on the right
- Click any friend's panel to expand it full-screen (spectate mode)
- Real-time code sync via WebSockets
- Color-coded player cursors and typing indicators
- Shared console output — everyone sees run results
- Party chat
- Multi-language support (JS, Python, HTML, CSS, TypeScript, Rust, Go)
- JavaScript code execution built in (Ctrl+Enter to run)

## Getting Started

```bash
npm install
npm start
```

Then open `http://localhost:3000` in your browser. Share the URL with friends on your network.

## Architecture

```
server.js          — Node.js HTTP + WebSocket server
public/
  index.html       — Lobby + split-screen layout
  style.css        — Dark theme UI
  app.js           — Client: editor, WebSocket, chat, console
```
