# Jan-Sahayak AI — GitHub Upload & Free Deployment Guide (Hinglish)

> **Security Rule:** Kabhi bhi `backend/.env`, `users.json`, `conversations.json`, ya `applications.json` GitHub par upload mat karna! `.gitignore` aur ye folder pehle se clean hain.

---

## Step 1: GitHub Par Code Upload Kaise Karein

1. **GitHub par naya empty repository banao:**
   - https://github.com/new par jao.
   - Repository name: `jan-sahayak-ai`
   - Visibility: `Public` (ya `Private`)
   - **Important:** `Add a README file` **unchecked** rakho → **Create repository** click karo.

2. **Is clean folder (`jan-sahayak-github-ready`) mein PowerShell / Terminal kholo aur ye commands run karo:**
   ```powershell
   git init
   git add .
   git status
   ```
   > Check karo ki `git status` mein **`.env`**, **`users.json`**, **`node_modules`**, ya **`.venv`** na dikhe!

3. **Commit & Push karo:**
   ```powershell
   git commit -m "Initial commit: Jan-Sahayak AI complete prototype"
   git branch -M main
   git remote add origin https://github.com/<APNA-USERNAME>/jan-sahayak-ai.git
   git push -u origin main
   ```
   *(Agar login maange to browser popup ya GitHub Personal Access Token se sign in kar lena.)*

---

## Step 2: Backend Deploy Karein (Render — Free Tier)

1. https://render.com par **Sign up with GitHub** karo.
2. **New +** → **Web Service** (ya **Blueprint** choose karo — `render.yaml` auto-detect ho jayega!).
3. Apna `jan-sahayak-ai` GitHub repo select karo.
4. Manual settings (agar Web Service choose karo):
   - **Root Directory:** `backend`
   - **Runtime:** `Python 3`
   - **Build Command:** `pip install -r requirements.txt`
   - **Start Command:** `uvicorn app.main:app --host 0.0.0.0 --port $PORT`
   - **Health Check Path:** `/api/health`
5. **Environment Variables** add karo (apni real keys yahan daalo, GitHub par nahi!):
   - `APP_ENV` = `production`
   - `PYTHON_VERSION` = `3.12.10`
   - `GEMINI_API_KEY` = *(apni Gemini key)*
   - `GEMINI_MODEL` = `gemini-3.5-flash-lite`
   - `GROQ_API_KEY` = *(apni Groq key — optional backup)*
   - `GROQ_MODEL` = `qwen/qwen3.8-27b`
   - `TAVILY_API_KEY` = *(apni Tavily key)*
   - `SERPER_API_KEY` = *(apni Serper key — optional failover)*
   - `SEARCH_PROVIDER` = `auto`
   - `AUTH_SECRET` = *(koi bhi lambi random 64-char string)*
   - `ENABLE_MODERATION` = `true`
   - `ALLOWED_ORIGINS` = `https://your-app.vercel.app` *(Vercel URL milne ke baad update kar dena!)*
6. **Deploy** click karo → `https://jan-sahayak-backend.onrender.com` jaisa live URL milega.
   - Check karo: `https://jan-sahayak-backend.onrender.com/api/health` → `{"status":"ok", ...}`!

> **Render Free Tier Tip:** 15 min inactivity ke baad server sleep ho jaata hai; pehla request ~30–50 sec le sakta hai. Hackathon demo se 2 min pehle `/api/health` khol kar warm kar lena!

---

## Step 3: Frontend Deploy Karein (Vercel — Free Tier)

1. https://vercel.com par **Continue with GitHub** karo.
2. **Add New Project** → `jan-sahayak-ai` repo **Import** karo.
3. Settings set karo:
   - **Framework Preset:** `Vite`
   - **Root Directory:** `frontend`
   - **Build Command:** `npm run build`
   - **Output Directory:** `dist`
4. **Environment Variable** add karo:
   - **Name:** `VITE_API_URL`
   - **Value:** `https://jan-sahayak-backend.onrender.com` *(Render wala URL, bina trailing `/` ke!)*
5. **Deploy** click karo → `https://jan-sahayak-ai.vercel.app` live mil jayega!
6. **Final Step (IMPORTANT for CORS):** Render ke **`ALLOWED_ORIGINS`** mein apna exact Vercel URL (`https://jan-sahayak-ai.vercel.app`) daal kar backend redeploy / save kar do!

---

## Step 4: Live Mic Check
- Vercel automatically **HTTPS** deta hai — isliye **Chrome / Edge** mein live **Microphone (`SpeechRecognition`)** seamlessly kaam karega!
- *(Hackathon ke baad security ke liye purani chat-shared API keys rotate kar lena.)*
