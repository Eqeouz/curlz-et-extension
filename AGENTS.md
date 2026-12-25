# Rules for any AI working on this project

The storefront is finished and approved by the client. These rules outrank style preferences.

- `index.html` is plain HTML, CSS and JavaScript on purpose. Do not convert it to React, Tailwind or any framework.
- Do not change its layout, wording, colours, spacing, fonts or animation unless the user names that exact change.
- Logo: use `public/img/wordmark.svg` and `public/img/ce.svg`. Never redraw the logo or type it out in a font.
- Images: use the files in `public/img/`. Never generate, replace or hotlink images.
- Fonts: use the files in `public/fonts/` (Urbanist, Manrope, Script).
- Orders go to WhatsApp through a wa.me link. There is no online payment.
- New features go in new files. If a change to `index.html` is unavoidable, change the fewest lines possible.

## My Shop (/manage)

- `server.js`, `manage.html`, `src/manage.js` and `firestore.rules` are finished and tested. Do not rewrite them or replace the design.
- Setup only needs: Firebase connected (Firestore + Google sign-in), its web config saved as `firebase-applet-config.json` in the project root, the two emails filled in inside `firestore.rules`, and those rules deployed.
- Config fields used: `projectId`, `apiKey`, `authDomain`, `appId`, `firestoreDatabaseId`.
- `firestore.rules` is what keeps strangers out. Never loosen it. The server has no admin key; it saves with the signed-in person's own token.
- Products are one document, `shop/catalog`. It is created on the first save, so no seeding is needed.
- The shop page must never load Firebase.
