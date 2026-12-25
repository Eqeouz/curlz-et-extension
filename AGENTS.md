# Rules for any AI working on this project

The storefront is finished and approved by the client. These rules outrank style preferences.

- `index.html` is plain HTML, CSS and JavaScript on purpose. Do not convert it to React, Tailwind or any framework.
- Do not change its layout, wording, colours, spacing, fonts or animation unless the user names that exact change.
- Logo: use `public/img/wordmark.svg` and `public/img/ce.svg`. Never redraw the logo or type it out in a font.
- Images: use the files in `public/img/`. Never generate, replace or hotlink images.
- Fonts: use the files in `public/fonts/` (Instrument Serif, Manrope, Script; Urbanist is for My Shop only).
- Orders go to WhatsApp through a wa.me link. There is no online payment.
- New features go in new files. If a change to `index.html` is unavoidable, change the fewest lines possible.

## My Shop (/manage)

- Hosted on Netlify. `lib/shop.js` is the backend, run by `netlify/functions/shop.mjs`; `server.js` is only for local work.
- `firebase-config.json` holds the public Firebase web config. `{}` means My Shop isn't connected and the shop shows `lib/starting-products.js`.
- `firestore.rules` is what keeps strangers out. Paste it into the Firebase console with the real emails; never commit the emails here. Never loosen it.
- The shop page must never load Firebase.
