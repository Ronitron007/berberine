# Releasing Berberine

This guide explains how to release a new version of Berberine for macOS.

## What is macOS Notarization?

**Notarization** is Apple's automated security review process for macOS apps distributed outside the Mac App Store. When you notarize an app:

1. You upload it to Apple's servers.
2. Apple scans it for malicious content and code-signing issues.
3. If it passes, Apple "stamps" it with a notarization ticket.
4. You staple that ticket to your app so it works offline.

**Why notarization matters:** Starting with macOS 10.15 Catalina, **Gatekeeper** (Apple's security system) blocks apps that aren't signed and notarized. Users see a warning that the app "cannot be opened because the developer cannot be verified." Notarization fixes this—your users can install and run Berberine without security warnings.

The four steps are:
1. **Sign** all binaries with your Developer ID Application certificate.
2. **Submit** the signed app to Apple's notarization service.
3. **Wait** for Apple to approve it (usually 1-5 minutes).
4. **Staple** the approval ticket to your app and DMG.

Our release script automates all four steps.

## One-Time Setup

### 1. Apple Developer Program ($99/year)

You need an active [Apple Developer Program](https://developer.apple.com/programs/) membership to create signing certificates and use notarization.

### 2. Create a Developer ID Application Certificate

1. Go to [Apple Developer Certificates](https://developer.apple.com/account/resources/certificates).
2. Click **+** to create a new certificate.
3. Select **Developer ID Application** (for apps distributed outside the Mac App Store).
4. Follow the prompts to create a Certificate Signing Request (CSR) using Keychain Access.
5. Download the certificate and **export it as a .p12 file**:
   - Open it in Keychain Access.
   - Right-click → Export.
   - Choose **Personal Information Exchange (.p12)**.
   - Set a strong password (you'll need this for GitHub secrets).

### 3. Create an App Store Connect API Key

Notarization requires an App Store Connect API key (not your Apple ID password).

1. Go to [App Store Connect → Users and Access → Keys](https://appstoreconnect.apple.com/access/api).
2. Click **+** to generate a new key.
3. Give it a name (e.g., "Berberine Notarization") and **Admin** access.
4. **Download the .p8 file immediately**—you can only download it once.
5. Note the **Key ID** (e.g., `ABCD1234EF`) and **Issuer ID** (a UUID).

### 4. Create a Cloudflare R2 Bucket

1. Log in to your Cloudflare account.
2. Go to **R2 Object Storage**.
3. Create a new bucket (e.g., `berberine-releases`).
4. Create an **R2 API Token**:
   - Go to **Manage R2 API Tokens**.
   - Click **Create API Token**.
   - Give it **Read & Write** permissions for your bucket.
   - Save the **Access Key ID** and **Secret Access Key** (shown only once).
5. Note your **R2 endpoint**: `https://<account-id>.r2.cloudflarestorage.com`
   - Find your account ID in the R2 dashboard URL.

### 5. Set Up a Custom Domain for Downloads (Optional but Recommended)

To serve downloads at `dl.berberine.app`:

1. In your R2 bucket settings, go to **Settings → Public Access**.
2. Connect a custom domain: `dl.berberine.app`.
3. Cloudflare will guide you through DNS setup.

Alternatively, deploy a small Cloudflare Worker that reads `latest.json` from R2 and redirects `/download` to the latest DMG URL.

## GitHub Secrets

Add these secrets to your repository at **Settings → Secrets and variables → Actions → Repository secrets**:

| Secret Name | Description | How to Get It |
|-------------|-------------|---------------|
| `MACOS_CERTIFICATE` | Base64-encoded .p12 certificate | `base64 -i DeveloperID_Application.p12 \| pbcopy` |
| `MACOS_CERTIFICATE_PWD` | Password for the .p12 file | The password you set when exporting |
| `KEYCHAIN_PASSWORD` | Temporary keychain password for CI | Any secure random string (e.g., from `openssl rand -base64 32`) |
| `APPLE_SIGNING_IDENTITY` | Full signing identity string | `"Developer ID Application: Your Name (TEAM123456)"` from `security find-identity -v -p codesigning` |
| `APPLE_TEAM_ID` | 10-character Apple Team ID | Found in [Apple Developer Membership](https://developer.apple.com/account/#/membership/) (e.g., `TEAM123456`) |
| `APPLE_CONNECT_KEY_ID` | App Store Connect API Key ID | From the Keys page (e.g., `ABCD1234EF`) |
| `APPLE_CONNECT_ISSUER_ID` | App Store Connect API Issuer ID | UUID on the Keys page |
| `APPLE_CONNECT_KEY_P8` | Base64-encoded .p8 key | `base64 -i AuthKey_ABCD1234EF.p8 \| pbcopy` |
| `R2_ENDPOINT` | Cloudflare R2 endpoint URL | `https://<account-id>.r2.cloudflarestorage.com` |
| `R2_ACCESS_KEY_ID` | R2 API token Access Key ID | From R2 API Token creation |
| `R2_SECRET_ACCESS_KEY` | R2 API token Secret Access Key | From R2 API Token creation (shown once) |
| `R2_BUCKET` | R2 bucket name | Your bucket name (e.g., `berberine-releases`) |

**Security Note:** Never commit these secrets or echo them in logs. The GitHub Actions workflow is configured to never log `APPLE_TEAM_ID` or other sensitive values.

## How to Cut a Release

### 1. Update the Version

Edit `deepwidgets/release.json`:

```json
{
  "version": "0.4.0",
  "build": 1
}
```

Commit the change:

```bash
git add deepwidgets/release.json
git commit -m "Release v0.4.0"
```

### 2. Create and Push a Tag

```bash
git tag v0.4.0
git push origin v0.4.0
```

### 3. GitHub Actions Takes Over

The workflow (`.github/workflows/release-mac.yml`) will automatically:
1. Build the app.
2. Sign all nested binaries (Electron helpers, .node addons, Python, etc.).
3. Sign the main app bundle.
4. Notarize the app with Apple.
5. Create and sign a DMG.
6. Notarize the DMG.
7. Verify signatures with `spctl -a -vvv`.
8. Upload the DMG to R2 at `releases/mac/0.4.0/Berberine-0.4.0-arm64.dmg`.
9. Write `latest-mac.yml` (for electron-updater) and `latest.json` (for the download service).

You can monitor progress in the **Actions** tab of your GitHub repository.

### 4. Verify the Release

Once the workflow completes:

1. Download the DMG from `https://dl.berberine.app/releases/mac/0.4.0/Berberine-0.4.0-arm64.dmg`.
2. Open it on a Mac and verify Gatekeeper accepts it without warnings.
3. Check that `latest.json` has the new version:
   ```bash
   curl https://dl.berberine.app/releases/mac/latest.json
   ```

### 5. Announce the Release

Update the website, notify users, etc. The DMG and manifests are immutable—you cannot overwrite them without changing the version.

## Local Testing (Unsigned Mode)

To test the release process locally **without signing or uploading**:

```bash
./scripts/release-mac.sh --unsigned
```

This builds an unsigned DMG at `apps/desktop/out/Berberine-<version>-arm64-unsigned.dmg`.

**Warning:** Gatekeeper will block unsigned DMGs on modern macOS. Use this only for local CI testing or development.

## Troubleshooting

### "No identity found" error

Your certificate isn't in the keychain. Re-import it:

```bash
security import DeveloperID_Application.p12 -k ~/Library/Keychains/login.keychain-db
```

Then find the identity string:

```bash
security find-identity -v -p codesigning
```

### Notarization fails with "Invalid credentials"

Double-check:
- `APPLE_CONNECT_KEY_ID`, `APPLE_CONNECT_ISSUER_ID`, and `APPLE_CONNECT_KEY_P8` match your App Store Connect API key.
- The .p8 file is base64-encoded correctly: `base64 -i AuthKey_*.p8` (no line breaks in the secret).

### DMG upload fails

Verify R2 credentials and endpoint:

```bash
aws s3 ls s3://$R2_BUCKET --endpoint-url $R2_ENDPOINT
```

If this fails, check your R2 API token permissions and bucket name.

### Gatekeeper still blocks the app

The notarization didn't staple correctly. Check the stapling step:

```bash
xcrun stapler validate Berberine.app
```

If it says "not found," re-run `xcrun stapler staple` and verify with `spctl -a -vvv Berberine.app`.

## Important Notes

### Bundle ID, Team ID, and Feed URL Are Locked In

The **first shipped DMG** locks in:
- **Bundle ID**: `com.rohanmalik.berberine`
- **Team ID**: Your 10-character Apple Team ID
- **Update feed URL**: `https://dl.berberine.app/releases/mac/`

Changing these after users install the app breaks auto-updates. If you need to change them, users must manually download and reinstall the new app.

### Version Must Always Increase

electron-updater compares versions semantically. Never reuse a version number—it confuses the updater and R2 refuses overwrites anyway.

### DMGs Are Immutable

The release script uses **create-only** uploads. You cannot overwrite a versioned DMG in R2. If a release is broken, increment the version and release again.

## References

- [Apple Notarization Guide](https://developer.apple.com/documentation/security/notarizing_macos_software_before_distribution)
- [electron-updater Documentation](https://www.electron.build/auto-update)
- [Cloudflare R2 Documentation](https://developers.cloudflare.com/r2/)
- [codesign Manual](https://keith.github.io/xcode-man-pages/codesign.1.html)
