# KumustaCheck

A family safety check-in app for Filipino households. Each member taps a big **"I'm Okay"** button once a day; if a check-in is missed, the rest of the family circle is alerted so someone can call or visit.

Built with **Expo (React Native, TypeScript)**, **React Native Firebase** (Auth, Firestore, Functions) and **Cloud Functions** for alerts.

- Package / bundle ID: `com.kumustacheck.app`
- Firebase project: `kumustacheck-92693`

## Getting started

```bash
git clone https://github.com/kumustacheck-dot/KumustaCheck.git
cd KumustaCheck
npm install
```

## Features

Plans follow Chapter 1, Table 1.1. **Pilot mode:** there is no payment gateway. On *Choose a Plan* (More → Choose a Plan) any member can switch the family's plan, or start the simulated 30-day Family Plus trial, and the change applies immediately. Locks are enforced in the app **and** in the Firestore/Storage rules.

| Feature | Plan | Status |
|---|---|---|
| Sign-in: email & password, Google, phone (SMS); mobile number on every profile | All | ✅ |
| Family circle: create, invite code, join, leave; member limits 2 / 4 / 6 / 10 | All | ✅ |
| Daily "I'm Okay" check-in + reminder, check-in history | Free | ✅ |
| Missed-check-in notifications with **Call** and **"I checked on them"** | Free | ✅ |
| One-Tap SOS (location, 5-second cancel, call each contact, Call 911) | Free | ✅ |
| Routine Checklist, family updates (text), manual location sharing | Free | ✅ |
| Notifications (bell icon) | Free | ✅ |
| Choose a Plan (Screen 10), pilot plan switcher + 30-day trial | — | ✅ |
| Kumusta Moments: photos and voice messages (30/month; unlimited on Premium) | Basic | ✅ Phase 2 |
| Comments and reactions (hearts) | Basic | ✅ Phase 2 |
| Family calendar + milestone reminders (7:00 AM daily) | Basic | ✅ Phase 2 |
| On-demand location (ask; the member approves each request) | Basic | ✅ Phase 2 |
| Family Pulse: weekly check-in grid, highlights, Sunday 6 PM summary | Plus | ✅ Phase 3 |
| Live location on a family map (1, 4 or 24 hours, then it turns off) | Plus | ✅ Phase 3 |
| Safe Arrival: saved places, "on the way" and "arrived" alerts | Plus | ✅ Phase 3 |
| Voice-assisted check-in ("I'm okay" / "Ayos lang ako") | Plus | ✅ Phase 3 |
| Smart Family Alerts: re-alert after 2 h with no follow-up, SOS still open after 10 min, late 3 days in a row | Plus | ✅ Phase 3 |
| SMS notifications: text backup for missed check-ins, SOS, smart alerts, safe arrivals (**simulated**, see below) | Premium | ✅ Phase 4 |
| Custom location-sharing schedules (e.g. weekdays 6:30–8:00 AM) | Premium | ✅ Phase 4 |
| Advanced location notifications: "alert my family if I'm not there in 30 min / 1 h / 2 h" | Premium | ✅ Phase 4 |
| Unlimited Kumusta Moments | Premium | ✅ |
| Advanced activity reports: monthly per-member check-in rates, weekly trend, safety and activity totals, share as text | Premium | ✅ Phase 4 |
| Priority support: in-app help requests marked priority; team replies from the Firebase console | Premium | ✅ Phase 4 |

## Project layout

```
src/app/            Screens (Expo Router: every file is a route)
  (auth)/           Sign in, sign up, phone, password reset
  onboarding/       Name + check-in time, create or join a circle
  (tabs)/           Home, Updates, Check-in (center heart), Location, More
  notifications, sos, routines, compose, post/[id], calendar, event, history, settings/
src/components/     Shared UI
src/context/        SessionContext: signed-in user, circle and members (live)
src/lib/            Firebase, data access (api.ts), plans, notifications, dates
functions/          Cloud Functions (TypeScript): circles, notifications, missed-check-in sweep
firestore.rules     Firestore security rules (incl. plan locks)
storage.rules       Storage rules for Kumusta Moments media
```

## One-time setup

### 1. Firebase console (project `kumustacheck-92693`)

1. **Create the Firestore database**: Build → Firestore Database → Create database, location **asia-southeast1 (Singapore)**, production mode.
2. **Upgrade to the Blaze plan** (needed for Cloud Functions and Storage). Small usage stays within the free allowance.
   Then **Build → Storage → Get started** (same region) for Kumusta Moments photos and voice messages.
3. **Authentication → Sign-in method**: enable **Email/Password**, **Google** and **Phone**.
4. **Add SHA fingerprints** for Android (Project settings → your Android app). Google and Phone sign-in need them. Get them from `npx eas-cli@latest credentials` (EAS builds) or `cd android && ./gradlew signingReport` (local builds).
5. **Google Maps (Android)**: in Google Cloud console (same project) enable **Maps SDK for Android**, create an API key restricted to Android apps (`com.kumustacheck.app` + your SHA-1), and put it in `.env.local` as `GOOGLE_MAPS_ANDROID_API_KEY=...` (see `.env.example`; never commit it). For EAS builds, add it as an EAS environment variable. iOS uses Apple Maps and needs no key.
6. **Download a fresh `google-services.json` and `GoogleService-Info.plist`** after steps 3–4, and replace the ones in the project root. Google sign-in reads its web client ID from `google-services.json`.

### 2. Expo / EAS (push notifications and builds)

```bash
npx eas-cli@latest login
npx eas-cli@latest init          # adds extra.eas.projectId to app.json (enables push)
npx eas-cli@latest credentials   # Android: upload an FCM V1 service-account key; iOS: let EAS manage the push key
```

### 3. Deploy the backend

```bash
firebase deploy --only firestore,storage,functions
```

## Running the app

The app uses native Firebase modules, so it needs a **development build**. It won't run in Expo Go.

```bash
# Android: cloud build (no Android Studio needed), then install the APK on your phone
npx eas-cli@latest build --profile development --platform android
# or a local build if Android Studio is installed:
npx expo run:android

npx expo start          # start the dev server, then open the dev build on your phone
```

iOS builds need a Mac or EAS (`--platform ios`, requires an Apple Developer account).

## Checks

```bash
npm run typecheck
npm run lint
cd functions && npm run build
```

## SMS in pilot mode

No SMS provider is connected and **no real texts are sent**. `functions/src/sms.ts` writes each text that would go out (160 characters max, to members with a mobile number who haven't turned SMS off) to `circles/{id}/smsOutbox`, and the app shows it under More → SMS alerts → *Simulated SMS outbox*. To go live later, implement `deliver()` in `sms.ts` with a provider (e.g. Semaphore) and set `SMS_MODE=live`.

## Answering support requests

Help requests are stored in `supportRequests` (Premium ones have `priority: true`). To answer one, open it in the Firebase console and set a `reply` field: the member is notified, and the status changes to `answered`.

## Background location (Family Plus)

Live location and Safe Arrival use background location, but **only** while a member has turned live sharing on (it stops automatically after 1, 4 or 24 hours), has a trip in progress, or has set location schedules (Premium: updates keep running at low power but are uploaded only inside the scheduled times). Android shows a notification the whole time. Google Play requires a background-location declaration and a short video in the Play Console before release, and Apple reviews the "Always" location reason. Both are already explained in the permission texts in `app.json`.

## How missed check-ins work

Each member picks a daily check-in time (in their own time zone) and gets a local reminder then. Every 15 minutes, `missedCheckInSweep` looks for members who haven't checked in **60 minutes** after their time, and alerts the rest of the circle once that day. The grace period is `MISSED_GRACE_MINUTES` in `functions/src/time.ts` and `src/lib/status.ts`.

With **Smart Family Alerts** (Family Plus), `smartAlertsSweep` runs every 5 minutes: if nobody has checked in **or** tapped "I checked on…" 2 hours after the alert, the family is alerted again, and an SOS nobody has resolved after 10 minutes is sent again. `endExpiredTrials` moves circles back to Free when the 30-day pilot trial ends.

> KumustaCheck is a family notification tool, not an emergency or medical monitoring service.
