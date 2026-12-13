# KumustaCheck

A family safety check-in app for Filipino households. Each member taps a big **"I'm Okay"** button once a day; if a check-in is missed, the rest of the family circle is alerted so someone can call or visit.

Built with **Expo (React Native, TypeScript)** and **React Native Firebase** (Auth, Firestore).

> **This branch (`spark-plan`) runs on Firebase's free Spark plan:** no Cloud Functions and no Cloud Storage. The app itself sends notifications and checks for missed check-ins (see [How alerts work without a server](#how-alerts-work-without-a-server)). The version with Cloud Functions and Storage (Blaze plan) is on the `feature/app-phases-1-4` branch.

- Package / bundle ID: `com.kumustacheck.app`
- Firebase project: `kumustacheck-92693`

## Getting started

```bash
git clone https://github.com/kumustacheck-dot/KumustaCheck.git
cd KumustaCheck
npm install
```

## Features

Plans follow Chapter 1, Table 1.1. **Pilot mode:** there is no payment gateway. On *Choose a Plan* (More → Choose a Plan) any member can switch the family's plan, or start the simulated 30-day Family Plus trial, and the change applies immediately. Locks and member limits are enforced in the app **and** in the Firestore security rules.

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
| Kumusta Moments: photos (resized) and voice messages up to 90 s (30/month; unlimited on Premium) | Basic | ✅ Phase 2 |
| Comments and reactions (hearts) | Basic | ✅ Phase 2 |
| Family calendar + milestone reminders (7:00 AM, scheduled on each phone) | Basic | ✅ Phase 2 |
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

> Photos and voice messages are stored in Firestore (`circles/{id}/media`, under 1 MB each) because Cloud Storage needs the Blaze plan.

## Project layout

```
src/app/            Screens (Expo Router: every file is a route)
  (auth)/           Sign in, sign up, phone, password reset
  onboarding/       Name + check-in time, create or join a circle
  (tabs)/           Home, Updates, Check-in (center heart), Location, More
  notifications, sos, routines, compose, post/[id], calendar, event, history, settings/
src/components/     Shared UI
src/context/        SessionContext: signed-in user, circle and members (live)
src/lib/            Firebase, data access (api.ts), notify.ts (inbox + push + simulated SMS),
                    sweep.ts (missed check-ins and other alerts), plans, dates
firestore.rules     Firestore security rules: membership, plan locks and member limits
```

## One-time setup

### 1. Firebase console (project `kumustacheck-92693`)

The free **Spark** plan is enough: no card needed.

1. **Create the Firestore database**: Build → Firestore Database → Create database, **Standard** edition, location **asia-southeast1 (Singapore)** (permanent), production mode. (`firebase.json` also pins this location.)
2. **Authentication → Sign-in method**: enable **Email/Password**, **Google** and **Phone**. Under Phone, add **test phone numbers** (e.g. `+63 900 000 0001` / `123456`) for pilot testers: the free plan allows only a few real SMS codes per day.
3. **Add SHA fingerprints** for Android (Project settings → your Android app). Google and Phone sign-in need them. Get them from `npx eas-cli@latest credentials` (EAS builds) or `cd android && ./gradlew signingReport` (local builds).
4. **Google Maps (Android)**: in Google Cloud console (same project) enable **Maps SDK for Android**, create an API key restricted to Android apps (`com.kumustacheck.app` + your SHA-1), and put it in `.env.local` as `GOOGLE_MAPS_ANDROID_API_KEY=...` (see `.env.example`; never commit it). For EAS builds, add it as an EAS environment variable. iOS uses Apple Maps and needs no key.
5. **Download a fresh `google-services.json` and `GoogleService-Info.plist`** after steps 2–3, and replace the ones in the project root. Google sign-in reads its web client ID from `google-services.json`.

### 2. Expo / EAS (push notifications and builds)

```bash
npx eas-cli@latest login
npx eas-cli@latest init          # adds extra.eas.projectId to app.json (enables push)
npx eas-cli@latest credentials   # Android: upload an FCM V1 service-account key; iOS: let EAS manage the push key
```

### 3. Deploy the security rules and indexes

```bash
firebase deploy --only firestore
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
```

## SMS in pilot mode

No SMS provider is connected and **no real texts are sent**. `src/lib/notify.ts` writes each text that would go out (160 characters max, to members with a mobile number who haven't turned SMS off) to `circles/{id}/smsOutbox`, and the app shows it under More → SMS alerts → *Simulated SMS outbox*. Real SMS would need a server (Blaze plan) so the provider's API key stays secret.

## Answering support requests

Help requests are stored in `supportRequests` (Premium ones have `priority: true`). To answer one, open it in the Firebase console, set a `reply` field and change `status` to `answered`. The member sees the reply under More → Help & support.

## Background location (Family Plus)

Live location and Safe Arrival use background location, but **only** while a member has turned live sharing on (it stops automatically after 1, 4 or 24 hours), has a trip in progress, or has set location schedules (Premium: updates keep running at low power but are uploaded only inside the scheduled times). Android shows a notification the whole time. Google Play requires a background-location declaration and a short video in the Play Console before release, and Apple reviews the "Always" location reason. Both are already explained in the permission texts in `app.json`.

## How alerts work without a server

Each member picks a daily check-in time (in their own time zone) and gets a local reminder then. Alerts that a server would normally send on a schedule are handled by the family's own phones (`src/lib/sweep.ts`):

- **When it runs:** whenever someone opens the app, every 5 minutes while it's open, and in the background (`expo-background-task`, about every 15 minutes, when Android/iOS allows it; battery saver or force-closing the app can delay or stop it).
- **What it checks:** members who haven't checked in **60 minutes** after their time (`MISSED_GRACE_MINUTES` in `src/lib/status.ts`); with Family Plus, no follow-up 2 hours later, an SOS still open after 10 minutes, and the weekly Pulse (Sunday 6 PM); with Premium, trips not finished by their expected time; and the end of the 30-day pilot trial.
- **Sent once:** the phone that finds an alert first "claims" it in a Firestore transaction, so the family doesn't get duplicates.
- **Push notifications** go phone-to-phone through Expo's push service, using the push tokens saved on each member's record.

**Limitation:** if every family phone is off or the app is blocked from running in the background, a missed check-in is only noticed the next time someone opens the app. For a pilot this is fine; for a real launch, the Blaze version (`feature/app-phases-1-4`) runs these checks on a server.

**Free-plan quotas:** 50,000 database reads and 20,000 writes per day, and 1 GiB stored. A pilot with a handful of families stays well inside them.

> KumustaCheck is a family notification tool, not an emergency or medical monitoring service.
