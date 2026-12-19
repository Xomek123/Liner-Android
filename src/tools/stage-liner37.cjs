const fs = require('node:fs');
const path = require('node:path');
const [dist, www] = process.argv.slice(2);
const old = fs.readFileSync(path.join(www, 'index.html'), 'utf8');
const fresh = fs.readFileSync(path.join(dist, 'index.html'), 'utf8');
const csp = (html) => html.match(/<meta\b[^>]*http-equiv="Content-Security-Policy"[^>]*>/i)?.[0];
if (!csp(old) || csp(old) !== csp(fresh)) throw new Error('CSP differs; refusing to stage');
const entry = /<script\s+type="module"[^>]*>/g;
if ([...fresh.matchAll(entry)].length !== 1 || fresh.includes('src="./mobile.js"')) throw new Error('Unexpected web entry');
const updated = fresh.replace(entry, '<script src="./mobile.js"></script>\n    $&');
const [next = '3.7', previous = '3.6'] = process.argv.slice(4);
if (![next, previous].every(v => /^\d+\.\d+$/.test(v))) throw new Error('Invalid asset version');
const staging = path.join(path.dirname(path.dirname(www)), `assets-${next}-staging`);
const backup = path.join(path.dirname(path.dirname(www)), `assets-${previous}-retained`);
if (fs.existsSync(staging) || fs.existsSync(backup)) throw new Error('Staging or backup already exists');
fs.mkdirSync(staging);
fs.cpSync(path.join(dist, 'assets'), path.join(staging, 'assets'), {recursive: true});
fs.writeFileSync(path.join(staging, 'index.html'), updated);
fs.mkdirSync(backup);
for (const name of ['assets', 'index.html']) {
  fs.renameSync(path.join(www, name), path.join(backup, name));
  fs.renameSync(path.join(staging, name), path.join(www, name));
}
fs.rmdirSync(staging);
console.log('Web bundle staged; production CSP preserved');
