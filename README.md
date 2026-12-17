# ClipChef v1

A lean, high-performance Progressive Web App (PWA) that stores scalable cooking recipes as portable Markdown (`.md`) files in your own Google Drive (`clipchef/` Recipe Vault).

## Local Development (Demo Mode Ready)

You can run and test the entire Phase 1 UI immediately in **Local Demo Mode** (seeded with 3 realistic `.md` recipes in IndexedDB) without configuring `.env` credentials:

```bash
npm install
npm run dev
```

- Frontend (Vite): `http://localhost:5173`
- Backend (Hono): `http://localhost:8080`

## Verification Commands

```bash
npm test        # Run Vitest unit tests (Markdown parser, scaler, URL normalizer)
npm run typecheck
npm run build   # Builds dist/client and dist/server
npm start       # Serves compiled app on http://localhost:8080
```

## Google Cloud OAuth Setup (`drive.file`)

1. Open [Google Cloud Console](https://console.cloud.google.com/) and create or select a project.
2. Enable the **Google Drive API**.
3. Configure the **OAuth consent screen**:
   - Add the non-sensitive scope `https://www.googleapis.com/auth/drive.file` (plus `openid`, `email`, `profile`).
   - While in **Testing** mode, add your family/test Gmail accounts under **Test users** (refresh tokens expire every 7 days in Testing mode; publish to **In Production** to remove the 7-day expiry).
4. Under **Credentials → Create Credentials → OAuth client ID → Web application**:
   - **Authorized JavaScript origins:** `http://localhost:5173`, `http://localhost:8080` (plus your Cloud Run URL).
   - **Authorized redirect URIs:** `http://localhost:8080/api/auth/callback` (plus `https://<your-cloud-run-url>/api/auth/callback`).
5. Copy `.env.example` to `.env` and fill in `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, and a random `COOKIE_SECRET`.

## Cloud Run Deployment

The included `Dockerfile` builds a single stateless container (`min-instances = 0`, zero server database) serving both the compiled Vite PWA and `/api/*` routes on port `8080`.
