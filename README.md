# Toki AI

**Your Voice. Your Everyday Companion.**  
*Listen. Talk. Discover.*

Toki AI is a real-time Bangla, Banglish, and English AI voice companion with full-length voice-controlled music, live web search, verified Bangladesh news briefings, and Toki Connect private messaging.

## Running Locally in VS Code

1. **Prerequisites:** Install **Node.js 20+** and **VS Code**.
2. **Open the project folder** in VS Code.
3. **Create `.env`** in the project root by copying `.env.example`, then set your key:
   ```env
   GEMINI_API_KEY="YOUR_GEMINI_API_KEY"
   PORT=3000
   ```
4. **Install dependencies:** Open the VS Code terminal (`Ctrl + \``) and run:
   ```bash
   npm install
   ```
5. **Start the app:**
   - Either press **F5** (uses `.vscode/launch.json`), or run:
     ```bash
     npm run dev
     ```
6. Open **`http://localhost:3000`** in Chrome or Edge.

## Scripts & Checks

```bash
npm run dev    # Start Express + Vite dev server on http://localhost:3000
npm run lint   # TypeScript type check (tsc --noEmit)
npm test       # Run all unit tests
npm run build  # Build production frontend bundle to dist/
```

## Notes

- Keep `.env` private (never commit API keys to GitHub).
- Firebase configuration lives in `firebase-applet-config.json` and `src/lib/firebase.ts`.
- All API keys stay strictly server-side inside `server.ts` and `server/`.
