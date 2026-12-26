// SPDX-License-Identifier: AGPL-3.0-only
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const studio = fs.readFileSync(path.join(__dirname,'..','ui','studio.js'),'utf8');
function command(platform, ...args) {
 const setup = { gpu: {platform}, opencode1: {mcp: {'hex-helper': {command: [...args,'mcp']}}}};
 return vm.runInNewContext(studio.slice(studio.indexOf("function desktopCommand("),
     studio.indexOf("function shortcutList("))+'desktopCommand("excerpt 30 --save")', {setup});
}
test("PowerShell quotes the actual executable and embedded apostrophes", () => {
 assert.equal(command("windows", "D:\\Ali's SSD\\Hex Helper\\hex-helper.exe"),
   "& 'D:\\Ali''s SSD\\Hex Helper\\hex-helper.exe' excerpt 30 --save");
});
test("macOS commands quote the app path and shell metacharacters", () => {
 assert.equal(command("macos","/Users/A'B/$Test/Hex Helper.app/Contents/MacOS/hex-helper"),
   "'/Users/A'\\''B/$Test/Hex Helper.app/Contents/MacOS/hex-helper' excerpt 30 --save");
});
test("Linux respects both the portable binary and the Flatpak launcher", () => {
 assert.equal(command("linux","/opt/hex-helper"),"'/opt/hex-helper' excerpt 30 --save");
 assert.equal(command("linux","flatpak","run","io.github.Tihulu.HexHelper"),
   "'flatpak' 'run' 'io.github.Tihulu.HexHelper' excerpt 30 --save");
});
