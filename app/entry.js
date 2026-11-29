// The server's own code, bundled for the page (window.DabbirAPI): the statement reader, the price and
// merchant rules, and, for the artifact only, the API itself answering inside the browser.
// npx esbuild@0.24.0 app/entry.js --bundle --format=iife --global-name=DabbirAPI --outfile=ios/Dabbir/Web/api.js
export { onRequest } from "../functions/api/[[path]].js";
export { parseStatement, merchantCat } from "../lib/statement.js";
export { priceIn, guessCat, normalizeRouted } from "../lib/route.js";
export { numbersIn } from "../lib/arnum.js";
