# Curlz et Extension

- `/` is the shop. `/manage` is My Shop, where the owner changes prices, photos and stock.
- Run: `npm install`, then `npm run dev`. Live: `npm run build`, then `npm start`.
- Starting products and the WhatsApp number: `public/products.js`. After the first save in My Shop, products come from Firestore.
- Who can open My Shop: the email list in `firestore.rules`. Deploy the rules after changing it.
