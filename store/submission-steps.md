# LeanBook: Microsoft Store submission steps

What is in this folder:

- `listing.md`: every listing field, ready to paste, in English, Japanese and
  Simplified Chinese.
- `age-rating.md`: answers for the IARC age rating questionnaire.
- `screenshots/`: the three Store screenshots and the scripts that make them.
- `msix/`: the package manifest template, logos, and the scripts the
  "Microsoft Store package" workflow runs.

## Done once (2026-12-16)

- The name **LeanBook** is reserved under the **Lean Apps Studio** developer
  account. Store ID 9NZZJ07BGFM6.
- The repository variables `MSIX_IDENTITY_NAME` (LeanAppsStudio.LeanBook),
  `MSIX_PUBLISHER` (the `CN=` value from Product identity) and
  `MSIX_PUBLISHER_DISPLAY_NAME` (Lean Apps Studio) hold the values from
  Partner Center > LeanBook > Product management > Product identity. If they
  do not match, Partner Center rejects the upload with an identity error.

## Build the package

Pushing a `v*` tag runs `.github/workflows/store-msix.yml`, which waits for
the GitHub release, packages its Windows ZIP and tests the package. To build
it again for an existing release, open
https://github.com/abooodbah/leanbook/actions/workflows/store-msix.yml, select
**Run workflow** and enter the tag, such as `v0.3.0`.

Download the artifact `LeanBook-v0.3.0-store-msix`, unzip it and upload
`LeanBook-v0.3.0-x64.msix`. Do not upload anything from a `test-signing`
folder.

## Create the submission

Open LeanBook > **Start your submission** and fill in each section:

1. **Pricing and availability**: Markets: all markets. Visibility: public.
   Pricing: **Free**. No free trial.
2. **Properties**: Category **Books & reference**, subcategory **E-reader**
   if offered. Privacy policy URL:
   https://github.com/abooodbah/leanbook#privacy-policy. Website: empty.
   Support contact: https://github.com/abooodbah/leanbook/issues. "This
   product accesses, collects, or transmits personal information": No.
   System requirements: see `listing.md`.
3. **Age ratings**: the answers in `age-rating.md`.
4. **Packages**: upload the `.msix`. Leave the device family as Windows
   10/11 Desktop.
5. **Store listings**: English (United States) is listed already. Add
   Japanese (Japan) and Chinese (Simplified, China) with **Manage additional
   languages**. For each language paste the fields from its block in
   `listing.md`, and upload the screenshots with their captions.
6. **Submission options** > Restricted capabilities: the package declares
   `runFullTrust`. Paste this justification:

   > LeanBook is a desktop (Win32) application packaged with MSIX.
   > runFullTrust is required for any packaged desktop application. The app
   > only reads the books the user opens and does not change system settings.

7. Select **Submit to the Store**. Certification usually takes up to three
   business days. Partner Center emails the result.

Each later release is a new submission with the new `.msix` and the
"What's new" text in every language.

## Notes

- The Store signs the package. The repository never holds a signing
  certificate for it; the workflow's test-signed copy uses a throwaway
  certificate made for that run only.
- The Store version installs next to a ZIP installation without conflict.
  They are separate copies; Windows lets the user pick which one opens
  `.epub` files.
- Settings live under `HKCU\Software\LeanBook`, and the reading places,
  the bookmarks and the WebView2 data under `%LOCALAPPDATA%\LeanBook`. In the packaged app
  Windows keeps these in the package's own storage and removes them on
  uninstall.
