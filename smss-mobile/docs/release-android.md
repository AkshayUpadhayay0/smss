# Android release build (not run yet)

## Package id `com.smsserp.mobile` (permanent)

In use by the owner's instruction of 26 Dec 2026. It can never change once published on Google Play, so check it once more before the first store build. It is used by:
- `app.config.ts` (`android.package`, `ios.bundleIdentifier`);
- `google-services.json` (the Firebase Android app is registered against this id; a different id needs a new Firebase app and a new file).

## Already in place
- `eas.json`, profiles `preview` (APK, for a real-phone test) and `production` (app bundle for Play, version code raised by EAS):
  both set `EXPO_PUBLIC_API_BASE_URL=https://api.smss-erp.digital` and the Privacy Policy URL. A local `.env` is git-ignored and not uploaded.
- `google-services.json` is committed and matches the package id.
- `app.config.ts` has the EAS project id, the Firebase plugins and `POST_NOTIFICATIONS`.

## Steps (owner)
1. Check the package id above one last time.
2. Check `https://api.smss-erp.digital` answers and runs an API build with `api/Device/register`.
3. In a clean checkout: `npm ci`, `npm test`, `npm run typecheck`.
4. `npx eas-cli login` (the account that owns the EAS project).
5. Test build first: `npx eas-cli build --platform android --profile preview`. Install the APK on a real phone and check: a parent signs in,
   allows notifications, a row appears in `tb_user_devices`; sign-out turns it `is_active = false`; refusing the permission still signs in.
6. Store build: `npx eas-cli build --platform android --profile production`.
7. Signing key: EAS creates it at the first build. Download a copy (`npx eas-cli credentials`) and keep it safe.
8. Play Console: store listing, Data safety (includes the notification token), Privacy Policy URL, the background-location declaration for
   the driver screens (with a short video), and a demo login for the reviewer.

## Not covered
- iOS: needs `GoogleService-Info.plist`, an APNs key and an Apple developer account. Its configuration is unchanged.
- Registering a phone sends nothing by itself. Messages need the server's Firebase credentials and `Firebase:DryRun = false`.
