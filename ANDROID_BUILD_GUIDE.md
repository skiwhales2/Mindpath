# MindPath Android App Guide (`com.mindpath.study`)

MindPath is set up to work in **two** ways on Android:

1. **Installable Web App (PWA) — Ready Right Now**
   - Open your deployed MindPath URL in **Chrome on Android**.
   - Go to **Settings → MindPath app & offline study → Install MindPath** (or use the mobile menu button / Chrome menu → **Install app**).
   - Launches full-screen with its home screen icon, teal theme, splash screen, and cached lessons/flashcards offline.

2. **Native Android APK / Google Play Bundle (Capacitor)**
   This repository includes a pre-configured `android/` Capacitor project with package ID **`com.mindpath.study`** and app name **`MindPath`**.

## Requirements (Local Computer)
- **Node.js 20+**
- **Android Studio** (with Android SDK & Java 17+)

## Step 1: Point the Android Build at Your Live Backend
Because the APK runs bundled files locally inside Android's WebView, AI Tutor and course/lesson generation calls need your deployed HTTPS server URL.

Create a `.env.local` (or set in your build shell) before building the Android bundle:

```bash
VITE_API_BASE_URL=https://YOUR-DEPLOYED-MINDPATH-URL.example.com
```

*(Leave `VITE_API_BASE_URL` unset for normal web and installed PWA builds—relative `/api/...` routes are used automatically.)*

## Step 2: Build & Sync the Android Project
```bash
npm install
npm run cap:sync
```

## Step 3: Enable Google Sign-In for Android (Firebase)
1. Open the project in Android Studio:
   ```bash
   npm run cap:open
   ```
2. Run Gradle's `signingReport` task (Gradle panel → `Tasks → android → signingReport`) to copy your **SHA-1** and **SHA-256** fingerprints.
3. In **Firebase Console → Project Settings → Your apps → Add Android app**, register package name **`com.mindpath.study`** with those SHA-1 and SHA-256 fingerprints.
4. In **Firebase Console → Authentication → Settings → Authorized domains**, ensure `localhost` is listed for Capacitor's WebView origin.

## Step 4: Build an APK or Play Store Bundle (.aab)
- **Test APK (sideload to your phone)**: In Android Studio, choose **Build → Build Bundle(s) / APK(s) → Build APK(s)**.
- **Google Play Store (.aab)**: Choose **Build → Generate Signed Bundle / APK → Android App Bundle**, create/select your release keystore, and upload the signed `.aab` to Google Play Console.

## Offline Mode Notes
- Courses, lessons, knowledge concepts, flashcards, and profile data are cached automatically on the device whenever online.
- When offline, MindPath shows a subtle **Offline mode** notice, skips blocking network errors, and keeps reading lessons and reviewing flashcards working.
- AI features (Tutor replies, generating courses/lessons/practice, mock exams) gracefully pause with a plain-English message until connectivity returns.
