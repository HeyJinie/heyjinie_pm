// Vercel function: all /api/v1/* requests are rewritten here (see vercel.json).
// The Nest app is compiled to dist/ by `pnpm build` first.
module.exports = (req, res) => require('../dist/serverless').handler(req, res);
