# PROJECT SKYFORCE — Android APK via GitHub Actions

This setup keeps the existing React/Vite/Three.js game as the source of truth. GitHub Actions builds the web bundle, creates a temporary Capacitor Android project, forces the Android MainActivity to landscape, builds a debug APK, and uploads it as a workflow artifact.

## First run

1. Merge/copy these changes into the root of the existing repository.
2. Ensure the default branch is `main` or `master` (or edit the workflow branch filter).
3. Open **Actions** in GitHub.
4. Select **Build PROJECT SKYFORCE Android APK**.
5. Choose **Run workflow**.
6. When the run succeeds, open it and download `project-skyforce-debug-apk` under **Artifacts**.

A push to the configured branch that changes game/build files also triggers a build.

## Notes

- This produces a **debug APK** for testing, not a Play Store release.
- The APK is unsigned for release distribution; a release build needs a signing key stored as GitHub Actions secrets.
- The Android project is generated in CI on every run, so `android/` is not committed by this workflow.
- The application ID is `com.skyforce.flightsimulator`.
- `scripts/force-landscape.mjs` sets `android:screenOrientation="landscape"` on MainActivity.
- Capacitor 9 requires Node.js 24 or newer.
