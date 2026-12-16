#!/usr/bin/env node

const createSuite = require("./config-rules");
const { main, ...suite } = createSuite("en");

if (require.main === module) main();

module.exports = suite;
