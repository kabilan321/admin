// Unit tests: npm test (files in src/**/__tests__ ending .unit.spec.ts)
module.exports = {
  testEnvironment: "node",
  transform: {
    "^.+\\.[jt]s$": ["@swc/jest", { jsc: { parser: { syntax: "typescript", decorators: true }, target: "es2021" } }],
  },
  testMatch: ["**/src/**/__tests__/**/*.unit.spec.[jt]s"],
  modulePathIgnorePatterns: ["<rootDir>/.medusa/", "<rootDir>/dist/"],
}
