'use strict';

const fs = require('node:fs');
const path = require('node:path');

// 정션을 먼저 떼어 git checkout/reset/clean/remove가 링크 대상을 건드리지 못하게 한다.
function dropNodeModulesLink(slotDir) {
  const nm = path.join(slotDir, 'node_modules');
  try {
    if (!fs.lstatSync(nm, { throwIfNoEntry: false })?.isSymbolicLink()) return true;
    try { fs.unlinkSync(nm); } catch (e) {
      if (process.platform !== 'win32' || !fs.lstatSync(nm).isSymbolicLink()) throw e;
      fs.rmdirSync(nm);
    }
    return !fs.lstatSync(nm, { throwIfNoEntry: false });
  } catch { return false; }
}

module.exports = { dropNodeModulesLink };
