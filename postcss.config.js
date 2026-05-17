const path = require('path');

// In a pnpm monorepo, Next.js uses findUp to locate postcss.config.js.
// findUp walks UP from the CSS file until it hits a package.json,
// which means it stops at the monorepo root. So we put the postcss config
// HERE (monorepo root) and reference the web app's tailwind & autoprefixer.
const webDir = path.join(__dirname, 'apps', 'web');

module.exports = {
  plugins: {
    [require.resolve('tailwindcss', { paths: [webDir] })]: {
      config: path.join(webDir, 'tailwind.config.ts'),
    },
    [require.resolve('autoprefixer', { paths: [webDir] })]: {},
  },
};
