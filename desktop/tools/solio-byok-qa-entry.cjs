'use strict';

// Entry point of the separately named, local QA package only. byok-install-qa.cjs copies this
// file into the isolated stage and points package.json "main" here, so the normal main.cjs never
// starts an installed account, updater, URI handler or tray inside the QA package.
const fs = require('node:fs');
const path = require('node:path');
const {app} = require('electron');

const root = app.getAppPath();
const manifest = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
const runtime = JSON.parse(fs.readFileSync(path.join(root, 'runtime.json'), 'utf8'));
if (!app.isPackaged || manifest.solioByokQa?.schema !== 1 || manifest.name !== 'solio-byok-qa' ||
    runtime.mode !== 'development' || runtime.clientId !== 'platform') process.exit(78);
require('./solio-byok-qa-phase.cjs').start();
