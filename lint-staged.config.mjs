// Lints only the folder a staged file belongs to, with that folder's own ESLint/Prettier setup.
const quote = (files) => files.map((f) => JSON.stringify(f)).join(' ');
const forFolder = (dir) => (files) => [
  `npm --prefix ${dir} exec -- prettier --write ${quote(files)}`,
  `npm --prefix ${dir} exec -- eslint --fix --no-warn-ignored ${quote(files)}`,
];

export default {
  'backend/**/*.{ts,js,mjs}': forFolder('backend'),
  'frontend/**/*.{ts,tsx,js,mjs}': forFolder('frontend'),
};
