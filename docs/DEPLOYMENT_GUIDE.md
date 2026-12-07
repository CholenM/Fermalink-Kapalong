# Web Dashboard Deployment Guide (Vercel)

Deploy a **dedicated Vercel app** for Kapalong Cooperative (separate from Malagos).

---

## 1. Local Development

```bash
cd web
cp .env.example .env
# Edit .env with Kapalong's VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY
npm install
npm run dev
```

---

## 2. Deploy to Vercel

1. Push `Fermalink-Kapalong` to a GitHub repository (confirm `web/.env` and real secrets in `config.h` are not committed).
2. Go to [vercel.com](https://vercel.com) → **Add New Project** → import the `Fermalink-Kapalong` repo.
3. Set **Root Directory** to `web`.
4. Add Environment Variables:
   - `VITE_SUPABASE_URL` = Kapalong Supabase Project URL
   - `VITE_SUPABASE_ANON_KEY` = Kapalong Supabase `anon` public key
5. Click **Deploy**.
6. Open the deployed `https://fermalink-kapalong.vercel.app` link on any phone and tap **Add to Home Screen** to install as a PWA.
