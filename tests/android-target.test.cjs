const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');

function rig() {
  const window = {}, log = [];
  const context = vm.createContext({ window });
  for (const name of ['keys', 'android-target']) {
    const filename = path.resolve(__dirname, '../app/src/main/assets/' + name + '.js');
    vm.runInContext(fs.readFileSync(filename, 'utf8'), context, { filename });
  }
  const keys = new window.Keys({ key: (code, down) => log.push([code, down]) });
  const target = window.AndroidTarget;
  const legend = (lang, code) => target.layout(keys, lang).flat().find(k => k[0] === code)?.[1];
  return { keys, log, target, legend };
}

test('Android navigation uses standard keyboard HID chords and releases every key', () => {
  const { keys, log, target } = rig();
  const { actions, favorites } = target;
  assert.equal(new Set(favorites).size, favorites.length);
  assert.deepEqual(Array.from(favorites.slice(0, 4), i => actions[i][2]),
    ['MetaLeft Escape', 'MetaLeft KeyH', 'MetaLeft Tab', 'MetaLeft KeyN']);
  assert.ok(favorites.every(i => Number.isInteger(i) && actions[i]));
  const supported = new Set(target.layout(keys, 'US').flat().map(k => k[0]));
  for (const [name, hint, codes] of actions) {
    const chord = codes.split(' ');
    assert.ok(name && hint && chord.every(code => supported.has(code)));
    assert.ok(keys.combo(chord));
    assert.deepEqual(log.splice(0), [
      ...chord.map(code => [code, true]),
      ...chord.reverse().map(code => [code, false]),
    ]);
  }
  keys.tap('ShiftLeft');
  keys.combo(actions[0][2].split(' '));
  assert.deepEqual(log.slice(0, 3), [['ShiftLeft', true], ['ShiftLeft', false], ['MetaLeft', true]]);
  assert.equal(keys.latched.size, 0);
  assert.equal(keys.held.size, 0);
});

test('Android physical keyboard legends follow ES, Swiss German and US layouts', () => {
  const { keys, target, legend } = rig();
  for (const lang of ['ES', 'CH', 'US']) {
    assert.equal(target.layout(keys, lang).length, 5);
    assert.equal(legend(lang, 'MetaLeft'), 'Meta');
    assert.equal(legend(lang, 'ControlLeft'), 'Ctrl');
    assert.equal(legend(lang, 'AltLeft'), 'Alt');
    assert.equal(legend(lang, 'AltRight'), lang === 'US' ? undefined : 'AltGr');
  }
  assert.equal(legend('ES', 'Semicolon'), 'ñ');
  assert.equal(legend('CH', 'KeyY'), 'z');
  keys.tap('AltRight');
  for (const lang of ['ES', 'CH']) {
    assert.equal(legend(lang, 'Digit2'), '@');
    assert.equal(legend(lang, 'Digit6'), '¬');
    assert.equal(legend(lang, 'KeyE'), '€');
  }
  assert.equal(legend('CH', 'Digit8'), '¢');
  assert.equal(legend('ES', 'Digit5'), '€');
  keys.tap('AltRight');
  keys.tap('ShiftLeft');
  assert.equal(legend('US', 'Digit2'), '@');
  assert.equal(legend('CH', 'KeyZ'), 'Y');
  assert.equal(legend('ES', 'Semicolon'), 'Ñ');
  // An Android keyboard must not change the user's other saved profiles.
  assert.equal(keys.layout('ES', true).flat().find(k => k[0] === 'MetaLeft')[1], 'Win');
  assert.equal(keys.layout('ES', false).flat().find(k => k[0] === 'MetaLeft')[1], '⌘');
});
