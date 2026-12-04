// Jest for the ui/**/*.test.js files: `npx jest [path]`.
// oarepo-cli's `run.sh jstest --setup` is not implemented, so this replaces it. The webpack
// aliases (@js/..., mbdb-semantic-ui-react) are read from the webpack project that
// `invenio webpack create` builds (also by `run.sh install`); run that first.
const fs = require("fs");
const path = require("path");

const assets = path.join(__dirname, ".venv/var/instance/assets");
const { aliases } = require(path.join(assets, "build/config.json"));
const escape = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
// real paths, so a module reached by alias and by relative import is the same module
const real = (target) => {
  const p = path.join(assets, target);
  return fs.existsSync(p) ? fs.realpathSync(p) : p;
};

module.exports = {
  testEnvironment: "jsdom",
  roots: ["<rootDir>/ui"],
  setupFiles: ["<rootDir>/jest.setup.js"],
  // the tests count mock calls per test
  clearMocks: true,
  moduleNameMapper: Object.fromEntries(
    Object.entries(aliases)
      // the longest alias first: @js/oarepo_requests/get_access before @js/oarepo_requests
      .sort(([a], [b]) => b.length - a.length)
      .map(([alias, target]) => [
        `^${escape(alias)}(/.*)?$`,
        `${real(target)}$1`,
      ])
  ),
  // packages the webpack project has and the root node_modules does not
  modulePaths: [path.join(assets, "node_modules")],
  transform: {
    "\\.jsx?$": [
      "babel-jest",
      {
        presets: [
          ["@babel/preset-env", { targets: { node: "current" } }],
          "@babel/preset-react",
        ],
      },
    ],
  },
};
