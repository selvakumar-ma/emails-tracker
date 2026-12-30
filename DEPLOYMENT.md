# Deploying the web demo

The demo shows invented mail. It never connects to Gmail, so no Google setup is needed.

| Part | Folder | Host |
|---|---|---|
| Interface | `frontend/` | Vercel |
| API | `backend/` | Render |

Commit and push this repository to GitHub first. Both hosts build from it.

## 1. Backend on Render

1. In Render, choose **New > Blueprint** and select this repository. It reads `render.yaml`.
2. Enter the two values it asks for:
   - `DEMO_PASSWORD`: a new password of at least 12 characters, used nowhere else.
   - `ALLOWED_ORIGIN`: the address you expect Vercel to give you, such as `https://your-project.vercel.app`.
3. When it has deployed, open `https://<your-service>.onrender.com/health`. It should show `{"ok":true}`.

## 2. Interface on Vercel

1. **Add New > Project**, select the repository and set **Root Directory** to `frontend`.
2. In the Root Directory settings, keep **Include source files outside of the Root Directory** on (needed for `shared/`).
3. Add the environment variable `VITE_API_URL` with the Render address, with no trailing slash.
4. Deploy.

## 3. Join them

If Vercel's address differs from what you entered, change `ALLOWED_ORIGIN` in Render to match it exactly (no trailing
slash) and let it redeploy. Then open the Vercel address and sign in with the demo password.

Preview deployments have other addresses and cannot sign in. Use the production address.

## Before showing a client

- A free Render service sleeps when idle. Sign in a few minutes early.
- Choose **Settings > Reset demo** to restore the sample mail with current dates.
- Everyone signed in shares the same data.
- Check that your Vercel and Render plans allow business use.
