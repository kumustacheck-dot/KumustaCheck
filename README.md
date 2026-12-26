# KumustaCheck

A family safety check-in app for Filipino households. Each member taps a big **"I'm Okay"** button once a day. If a check-in is missed, the rest of the family circle is alerted so someone can call or visit.

Built with **Expo (React Native, TypeScript, Expo Router)** and **React Native Firebase** (Auth and Firestore). Android is the tested platform.

> **This app (`main` branch) runs on Firebase's free Spark plan:** no Cloud Functions and no Cloud Storage. The app itself sends notifications and checks for missed check-ins (see [How alerts work without a server](#how-alerts-work-without-a-server)). The version with Cloud Functions and Storage (Blaze plan) is on the `feature/app-phases-1-4` branch.

- Package / bundle ID: `com.kumustacheck.app`
- Firebase project: `kumustacheck-92693` (Firestore in `asia-southeast1`, Singapore)
- EAS project: `@kumustacheck/kumustacheck`

## Getting started

```bash
git clone https://github.com/kumustacheck-dot/KumustaCheck.git
cd KumustaCheck
npm install
cp .env.example .env.local   # optional: Google Maps key, see below
```

## Features

Plans follow Chapter 1, Table 1.1. **Pilot mode:** there is no payment gateway. On *Choose a Plan* (☰ menu → Choose a Plan) any member can switch the family's plan, or start the simulated 30-day Family Plus trial, and the change applies immediately. Locks and member limits are enforced in the app **and** in the Firestore security rules.

| Feature | Plan |
|---|---|
| Opening video: tapping the app shows a plain green screen (no logo), then a 4-second KumustaCheck video (muted, plays once, full width at 90% of the screen height). The app always waits for the video to be ready (the green screen stays up meanwhile); a load error is retried, and only if it keeps failing does the app open without it. It never runs longer than 5 s once it starts | All |
| Sign-in: email & password, Google, phone (SMS); a mobile number on every profile | All |
| Nickname ("Lola", "Kuya Ben"), set in My profile: shown to the family, in the Home greeting and used for @mentions | All |
| Family circle: create, invite code, join, leave; member limits 2 / 4 / 6 / 10 | All |
| Home dashboard: today's check-ins and feelings, alerts and activity, who is on the way, family updates, what's coming up; then **All features** (feature shortcuts, which fold away with **Hide / Show**, remembered on the phone), the **SOS** button below it, and the alerts status ("Alerts are on · checked X ago") at the very bottom | All |
| **Language: English or Tagalog** (☰ menu → Language · Wika): the whole app in Tagalog, including feelings ("Masaya · Happy") and dates. The choice is per phone; notifications sent to others and PDF reports stay in English | All |
| **Text size** (☰ menu → Text size): Small, Normal, Large or Extra large for the whole app, per phone | All |
| **Keep alerts working** (☰ menu): a step-by-step battery guide: Battery → Unrestricted; auto-start steps for every common Android brand (Tecno, Infinix, itel, Samsung, Xiaomi, Redmi, POCO, OPPO, realme, vivo, iQOO, Huawei, Honor, OnePlus, Pixel and others), with the phone's own brand shown first; and locking the app in recent apps. Home shows "Alerts are on · checked X ago", or an orange card when the guide isn't done or background checks seem paused | All |
| New-version banner on Home when a newer APK is listed in `latest-apk.json` (see Over-the-air updates) | All |
| **Emotion Tracker** (Feelings tab): one tap on a big face (Happy, Okay, Grateful, Tired, Sad, Worried, Angry, Sick, each with a Filipino word); an optional note (like a diary line), and the family's feelings today. Sad, Worried, Angry and Sick notify the family and show a **Call** button | All |
| **Feelings journal**: your own or any family member's feelings in a **Week** (one roomy row per day with the note), **Month** (calendar with a face per day; tap a day to read its note) or **Year** view (12 month cards with the most common feeling), plus a "most often" summary | All |
| Daily "I'm Okay" check-in with a reminder at each member's own time, check-in history | Free |
| Missed-check-in notifications with **Call** and **"I checked on them"** | Free |
| One-Tap SOS: location attached, 5-second cancel, call each contact, **Call 911**, "SOS resolved" notice | Free |
| Routine Checklist, with an optional time and a reminder on the assigned member's phone (or everyone's for "Anyone") | Free |
| Family updates (text), manual location sharing | Free |
| **@mentions** on Updates: tap a family member's name to mention them (tap again to remove); the name is highlighted and they get a "mentioned you" notification. Also in photo and voice captions (Basic) and comments (Basic) | Free |
| Location in words: place names instead of coordinates, an optional note, and an "I'm at / Heading to" status that lasts 12 hours | Free |
| **Stop sharing my location**: one button turns off every kind of sharing and tells the family | Free |
| Notifications (bell icon), grouped into one card per day (Today, Yesterday, then dates); short messages that use the nickname, or the first name if there is none, and no emojis (each card has its own icon). A second line appears only when it adds something, such as the due time, a place or who marked an SOS safe. Notifications saved with the older, longer wording are shown short too (`src/lib/noticeText.ts`). The ☰ menu next to the bell opens profile, family circle, plan and settings | Free |
| Choose a Plan, pilot plan switcher and 30-day trial | — |
| Kumusta Moments: photos (resized) and voice messages up to 90 s (30 a month; unlimited on Premium) | Basic |
| Comments and reactions (hearts) | Basic |
| Family calendar: events default to 7:00 PM and get a reminder 1 hour before; milestones remind at 7:00 AM the day before and on the day | Basic |
| On-demand location: ask, and the member approves each request | Basic |
| Family Pulse: weekly check-in grid, highlights, Sunday 6 PM summary | Plus |
| Live location on a family map: 1, 4 or 24 hours, or until turned off | Plus |
| Safe Arrival: saved places (address search or current location), "on the way" and "arrived" alerts | Plus |
| Voice-assisted check-in ("I'm okay" / "Ayos lang ako") | Plus |
| Smart Family Alerts: re-alert after 2 h with no follow-up, SOS still open after 10 min, late 3 days in a row | Plus |
| SMS notifications: text backup for missed check-ins, SOS, smart alerts, safe arrivals (**simulated**, see below) | Premium |
| Custom location-sharing schedules (e.g. weekdays 6:30–8:00 AM) | Premium |
| Advanced location notifications: "alert my family if I'm not there in 30 min / 1 h / 2 h" | Premium |
| Unlimited Kumusta Moments | Premium |
| Activity reports: pick a month and **Everyone** or **one member**. Each member's report shows check-in rate, on time / late / missed, usual time, best streak, activity and feelings for the month. **Download as PDF** (`expo-print` + share sheet): one member's report, or the family report (summary page, then a page per member) | Premium |
| Priority support: in-app help requests marked priority; the team replies from the Firebase console | Premium |

> Photos and voice messages are stored in Firestore (`circles/{id}/media`, under 1 MB each) because Cloud Storage needs the Blaze plan.

## Project layout

```
src/app/              Screens (Expo Router: every file is a route)
  (auth)/             Sign in, sign up, phone, password reset
  onboarding/         Create a Family Circle or Join via Invitation Code (name, phone, check-in time)
  (tabs)/             Home, Updates, Check-in (center heart), Feelings, Location
  more                The ☰ menu screen (opened from the button next to the bell)
  settings/           Profile (name, nickname, phone), members, check-in time, plan, privacy, SMS,
                      text-size, language, background (Keep alerts working)
  sos, notifications, routines, calendar, event, compose, post/[id], history,
  pulse, reports, safe-arrival, place, share-location, status,
  location-schedules, voice-check-in, support
src/components/       Shared UI (dashboard, family map, SplashVideo (opening video),
                      Splash (loading screen after sign-in), Back button, form fields,
                      header bell and ☰ menu, mention picker, FeelingsJournal,
                      appHealth: alerts status card and new-version banner)
src/context/          SessionContext: signed-in user, circle and members (live)
src/lib/              Firebase and data access (api.ts)
                      notify.ts: inbox + Expo push + simulated SMS
                      sweep.ts: missed check-ins and other scheduled alerts
                      background.ts: live location, Safe Arrival, stop sharing
                      *Reminders.ts: calendar and routine reminders on the phone
                      feelings.ts: Emotion Tracker; mentions.ts: @mentions
                      names.ts: nicknames and shortName() for notifications
                      i18n.ts + i18n/tl.ts: English / Tagalog; textSize.ts: text size
                      localStore.ts: small settings kept on the phone; latestVersion.ts
                      reports.ts: monthly report data; reportPdf.ts: PDF export
                      maps.ts, placeName.ts, memberStatus.ts, otaUpdates.ts, plans.ts, ...
plugins/              Config plugin for the Android build (Kotlin metadata fix)
assets/images/        KumustaCheck logo, icon, monochrome icon, splash-blank.png (empty native splash)
assets/videos/        KumustaCheck_Splash_4s.mp4 (opening video, 1080×1920, no sound)
firestore.rules       Security rules: membership, plan locks, member limits, nicknames,
                      feelings and notes (circles/{id}/feelings/{date}_{uid}) and mentions
```

`android/` and `ios/` are generated by `npx expo prebuild` and are not committed. Change native settings in `app.json`, `app.config.ts` or `plugins/` instead.

## One-time setup

### 1. Firebase console (project `kumustacheck-92693`)

The free **Spark** plan is enough: no card needed.

1. **Firestore database**: Standard edition, location **asia-southeast1 (Singapore)**, production mode. (`firebase.json` also pins this location.)
2. **Authentication → Sign-in method**: enable **Email/Password**, **Google** and **Phone**. Under Phone, add **test phone numbers** (e.g. `+63 900 000 0001` / `123456`) for pilot testers: the free plan allows only a few real SMS codes per day.
3. **SHA fingerprints** for Android (Project settings → your Android app). Google and Phone sign-in need them. For EAS builds, get them from `npx eas-cli@latest credentials`.
4. **Download a fresh `google-services.json` and `GoogleService-Info.plist`** after steps 2–3 and replace the ones in the project root. Google sign-in reads its web client ID from `google-services.json`.

### 2. Google Maps key (optional)

Without a key the app still works: the Location tab shows a **list** of family members and places instead of a map, and Add Place uses address search or the current location (`extra.mapsEnabled`, `src/lib/maps.ts`).

To turn the map on, enable **Maps SDK for Android** in Google Cloud console (same project), create an API key restricted to Android apps (`com.kumustacheck.app` + your SHA-1), and set `GOOGLE_MAPS_ANDROID_API_KEY` in `.env.local` (see `.env.example`; never commit it) or as an EAS environment variable. The key is built into the native app, so **adding it needs a new build**, not an OTA update. iOS uses Apple Maps and needs no key.

### 3. Push notifications

The FCM V1 service-account key is uploaded to EAS (`npx eas-cli@latest credentials` → Android). Push goes phone-to-phone through Expo's push service.

### 4. Deploy the security rules and indexes

```bash
firebase deploy --only firestore
```

## Running the app

The app uses native Firebase modules, so it needs a **development build**. It won't run in Expo Go.

EAS build profiles (`eas.json`):

| Profile | What it builds | Update channel |
|---|---|---|
| `development` | Dev-client APK that loads code from your computer | `development` |
| `preview` | Installable APK for testers | `preview` |
| `production` | Store build (version auto-increments) | `production` |

```bash
# Build once (cloud build, no Android Studio needed), then install the APK on the phone
npx eas-cli@latest build --profile development --platform android

# Day to day: start the dev server and open the dev build on the phone
npx expo start --dev-client --lan
# Phone connected by USB? Forward the port, then open http://localhost:8081 in the dev build
adb reverse tcp:8081 tcp:8081
```

For testers, build `--profile preview` and share the APK link from EAS.

iOS builds need an Apple Developer account and are not part of the pilot.

## Over-the-air updates

The app uses **EAS Update**, and installs updates **automatically, without asking** (`src/lib/otaUpdates.ts`). It checks when it opens and when it comes back to the foreground:

- an update that finishes downloading within 15 seconds of opening is applied at once (it looks like a slightly longer splash screen);
- otherwise it waits, and is applied the next time the app is opened, or brought back after at least 2 minutes away. Coming back from the camera, photo picker or a permission prompt doesn't count, so a half-written post is never lost.

The bottom of the ☰ menu shows the app version and the current update id.

```bash
npx eas-cli@latest update --branch preview --environment preview -m "What changed"
```

- `runtimeVersion` follows the app version (`policy: appVersion`). JavaScript-only changes can go out as an update.
- The current app version is **1.2.0** (added `expo-video` for the opening video; 1.1.0 added `expo-print` and `expo-sharing` for PDF reports). Updates published now reach only 1.2.0 builds; phones on an older version need the new APK.
- The native splash (Android's own launch screen) is plain green: `expo-splash-screen` uses the transparent `splash-blank.png` on `#2E7D32`, and the app keeps it up until the video's first frame is ready. Changing it needs a new build.
- Publishing over a slow connection: `--platform android` uploads only the Android bundle (there is no iOS build).
- **New-version banner:** `latest-apk.json` at the repo root lists the newest APK (`version`, `url`). The app reads it from GitHub, and when the version is newer than the installed one, Home shows a Download banner ("Later" hides it for that version). After building a new APK, update this file and push it.
- **Native changes** (a new native package, a permission, a plugin, the Maps key) need a version bump in `app.json` and a new build. Never send an update that relies on native code the installed build doesn't have.

## Languages (English / Tagalog)

Every text on screen goes through `t()` from `src/lib/i18n.ts`. The English text is the key, and `src/lib/i18n/tl.ts` holds its Tagalog version. A text with no Tagalog entry shows in English.

```tsx
<Text>{t("Checked in at {0}", [time])}</Text>
```

- Write **whole sentences** with `{0}`, `{1}` for the changing parts, never a sentence glued from pieces: Tagalog word order differs ("Hinihingi ni {0} ang lokasyon mo").
- When adding a screen text, add its Tagalog line to `tl.ts` in the same change.
- The language is read once at start-up (from `language.txt` on the phone); switching it restarts the app. Text size works the same way (`text-size.txt`).
- Notifications and SMS sent to the family are written once for everyone, so they stay in English. So do PDF reports.

## Checks

```bash
npm run typecheck
npm run lint
```

## SMS in pilot mode

No SMS provider is connected and **no real texts are sent**. `src/lib/notify.ts` writes each text that would go out (160 characters max, to members with a mobile number who haven't turned SMS off) to `circles/{id}/smsOutbox`, and the app shows it under ☰ menu → SMS alerts → *Simulated SMS outbox*. Real SMS would need a server (Blaze plan) so the provider's API key stays secret.

## Answering support requests

Help requests are stored in `supportRequests` (Premium ones have `priority: true`). To answer one, open it in the Firebase console, set a `reply` field and change `status` to `answered`. The member sees the reply under ☰ menu → Help & support.

## Location and privacy

- Location is **off until the member shares it**. Every share is a choice: a one-time share, approving a family member's request, live sharing, a Safe Arrival trip, or a Premium schedule.
- Places are shown **in words** (reverse geocoding on the phone) with a link to the map.
- **Stop sharing my location** (Location tab) clears the shared point, live sharing and schedules at once, and tells the family.
- Background location runs **only** while live sharing is on (1, 4 or 24 hours, or until turned off), a trip is in progress, or a schedule is set (updates are uploaded only inside the scheduled times). Android shows a notification the whole time.
- Google Play needs a background-location declaration and a short video before release, and Apple reviews the "Always" location reason. The permission texts in `app.json` already explain both.

## How alerts work without a server

Each member picks a daily check-in time (in their own time zone) and gets a local reminder then. Calendar and routine reminders are also scheduled on each phone. Alerts that a server would normally send on a schedule are handled by the family's own phones (`src/lib/sweep.ts`):

- **When it runs:** whenever someone opens the app, every 5 minutes while it's open, and in the background (`expo-background-task`, about every 15 minutes, when Android allows it; battery saver or force-closing the app can delay or stop it).
- **What it checks:** members who haven't checked in **60 minutes** after their time (`MISSED_GRACE_MINUTES` in `src/lib/status.ts`); with Family Plus, no follow-up 2 hours later, an SOS still open after 10 minutes, and the weekly Pulse (Sunday 6 PM); with Premium, trips not finished by their expected time; and the end of the 30-day pilot trial.
- **Sent once:** the phone that finds an alert first "claims" it in a Firestore transaction, so the family doesn't get duplicates.

**Limitation:** if every family phone is off or the app is blocked from running in the background, a missed check-in is only noticed the next time someone opens the app. For a pilot this is fine; for a real launch, the Blaze version (`feature/app-phases-1-4`) runs these checks on a server.

**Free-plan quotas:** 50,000 database reads and 20,000 writes per day, and 1 GiB stored. A pilot with a handful of families stays well inside them.

## Known limitations

**Platform and distribution**

- Android only. No iOS build has been made or tested.
- Not on Google Play yet: the app is installed from an APK link. Publishing needs Google's background-location declaration and a short demo video.
- Over-the-air updates reach only phones on the same app version (now 1.2.0). Native changes need a new APK.

**Alerts and reliability**

- No server: a missed check-in is noticed only when some family phone runs a check. If every family phone is off, or the app is blocked from running in the background, the alert comes the next time someone opens the app.
- Background checks run about every 15 minutes at best, so alerts are not exact to the minute.
- Battery savers on some brands (e.g. Tecno/HiOS, Xiaomi) can delay or stop background checks. ☰ menu → Keep alerts working walks members through allowing them.
- On the emulator, push notifications don't appear (the in-app inbox works). On real phones they do.

**SMS and payment**

- SMS is simulated: no real texts are sent. Real SMS needs a server (Blaze plan) and an SMS provider.
- No payment gateway: plans and the 30-day trial are free switches during the pilot.

**Location**

- A stale last-known location can make a Safe Arrival trip "arrive" right after it starts.
- Place names come from the phone's reverse geocoding, so their accuracy depends on the phone and the area.
- The live family map needs a Google Maps key; without one, a list with "Open in Maps" links is shown.
- Background location needs the member to choose "Allow all the time".

**Media and storage**

- Photos and voice messages are stored in Firestore (no Cloud Storage on Spark): photos are resized, each item stays under 1 MB, and voice messages are capped at 90 seconds.
- The Spark plan quotas (see above) suit a pilot, not a large number of families.

**Language**

- Tagalog covers the app's own text. Notifications, SMS and PDF reports stay in English, because the whole family receives the same text.
- What people write (updates, notes, comments) is not translated.
- Changing the language or text size restarts the app.

**Other**

- Voice check-in needs the phone's speech recognition (Google's speech service) and an internet connection.
- Call 911 only opens the phone dialer; the app isn't connected to emergency services.
- Support replies are written by hand in the Firebase console; there is no live chat.
- Reports cover one month at a time.

> KumustaCheck is a family notification tool, not an emergency or medical monitoring service.
