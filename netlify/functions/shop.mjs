import { purgeCache } from "@netlify/functions";
import { handle } from "../../lib/shop.js";
export default req => handle(req, () => purgeCache({ tags: ["products"] }));
export const config = { path: ["/products.js", "/photo/*", "/api/*"] };
