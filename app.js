// Entry point for hosts that run the app with Phusion Passenger, such as MyDevil,
// which starts app.js in the app's folder. It loads the compiled server (build with
// `npm run build` first). Passenger takes over its listen() call, so the PORT it
// listens on doesn't matter, but env.ts still requires one to be set.
require('./dist/server.js');
