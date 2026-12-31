const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');

function rig() {
  const window = {}, events = [];
  const context = vm.createContext({window});
  for (const file of ['keys','android-target']) {
    const filename = path.resolve(__dirname,'../app/src/main/assets/'+file+'.js');
    vm.runInContext(fs.readFileSync(filename,'utf8'), context, {filename});
  }
  const {Keys,AndroidTarget} = window;
  const keys = new Keys({key:(code,down)=>events.push([code,down])});
  function legend(layout,os,code) {
    const rows = os==='android' ? AndroidTarget.layout(keys,layout) : keys.layout(layout,os!=='mac');
    return rows.flat().find(key=>key[0]===code)?.[1];
  }
  const plan = (s,layout,os='win')=>Array.from(Keys.textPlan(s,layout,os),chord=>chord.join('+'));
  return {Keys,keys,plan,events,legend};
}

test('one-tap @ follows the selected remote layout and the target modifier',()=>{
  const {Keys,plan} = rig();
  const pc2 = 'AltRight+Digit2', mac2 = 'AltLeft+Digit2', shift2 = 'ShiftLeft+Digit2';
  const cases = {
    ES:[pc2,mac2], CH:[pc2,'AltLeft+KeyG'], US:[shift2,shift2],
    GB:['ShiftLeft+Quote',shift2], DE:['AltRight+KeyQ','AltLeft+KeyL'],
    FR:['AltRight+Digit0','Backquote'], IT:['AltRight+Semicolon','AltLeft+Semicolon'],
    PT:[pc2,mac2], 'CH-FR':[pc2,'AltLeft+KeyG'], SE:[pc2,mac2], FI:[pc2,mac2],
    DK:[pc2,'AltLeft+Backslash'], NO:[pc2,'Backslash'], LATAM:['AltRight+KeyQ','AltLeft+KeyQ'],
    PL:[shift2,shift2], DVORAK:[shift2,shift2], COLEMAK:[shift2,shift2]
  };
  assert.deepEqual([...Keys.layouts],Object.keys(cases));
  for (const [layout,[pc,mac]] of Object.entries(cases)) {
    for (const os of ['mac','win','ipad','android','linux','bios']) {
      assert.ok(Keys.supports('@',layout,os),layout+' '+os);
      assert.deepEqual(plan('@',layout,os),[os==='mac'||os==='ipad'?mac:pc],layout+' '+os);
    }
  }
  assert.equal(Keys.supports('@','constructor','mac'),false);
  assert.throws(()=>plan('@','__proto__'));
});

test('the remote layout determines letters, shifted digits, alternate levels and dead keys',()=>{
  const {plan,keys,legend} = rig();
  assert.deepEqual(plan('azqm,1','FR'),['KeyQ','KeyW','KeyA','Semicolon','KeyM','ShiftLeft+Digit1']);
  assert.deepEqual(plan('ê^','FR'),['BracketLeft','KeyE','AltRight+Digit9']);
  assert.deepEqual(plan('éàè','CH-FR'),['Semicolon','Quote','BracketLeft']);
  assert.deepEqual(plan('ßyZ','DE'),['Minus','KeyZ','ShiftLeft+KeyY']);
  assert.deepEqual(plan('a\u0303','PT'),['Backslash','KeyA']);
  assert.deepEqual(plan('Øø','NO'),['ShiftLeft+Semicolon','Semicolon']);
  assert.deepEqual(plan('Øø','DK'),['ShiftLeft+Quote','Quote']);
  assert.deepEqual(plan('Łź','PL'),['AltRight+ShiftLeft+KeyL','AltRight+KeyX']);
  assert.deepEqual(plan('[]','FR','mac'),['AltLeft+ShiftLeft+Digit5','AltLeft+ShiftLeft+Minus']);
  assert.deepEqual(plan('é','DVORAK','mac'),['AltLeft+KeyD','KeyD']);
  assert.deepEqual(plan('é','COLEMAK','mac'),['AltLeft+KeyK','KeyK']);
  assert.deepEqual(plan('Y','DE','mac'),['ShiftLeft+KeyZ']);
  assert.deepEqual(plan('€','GB','mac'),['AltLeft+Digit2']);
  assert.equal(legend('FR','mac','KeyM'),',');
  assert.equal(legend('FR','win','Digit2'),'é');
  keys.tap('ShiftLeft');
  assert.equal(legend('FR','win','Digit2'),'2');
  keys.tap('AltRight');
  assert.equal(legend('IT','win','BracketLeft'),'{');
  assert.equal(legend('DE','mac','Digit7'),'\\');
  assert.equal(legend('PL','android','KeyZ'),'Ż');
});

test('special characters use the same visible keys and release every modifier',()=>{
  const {keys,Keys,events,legend,plan} = rig();
  assert.equal(legend('SE','android','KeyA'),'a');
  keys.tap('AltRight');
  assert.equal(legend('SE','android','KeyA'),'á');
  assert.equal(legend('SE','win','KeyA'),'a');
  keys.clearLatches();
  assert.deepEqual(plan('á','SE','android'),['AltRight+KeyA']);
  assert.deepEqual(plan('á','SE','win'),['Equal','KeyA']);
  assert.ok(Keys.symbols('US','mac').includes('ñ'));
  assert.ok(!Keys.symbols('US','win').includes('ñ'));
  assert.throws(()=>plan('a漢b','PL'));
  for (const name of Keys.layouts) for (const os of ['win','mac','linux','android']) {
    const symbols=Keys.symbols(name,os);
    assert.ok(symbols.length>=32);
    assert.equal(new Set(symbols).size,symbols.length);
    for (const symbol of symbols) {
      events.length=0;
      assert.ok(keys.character(symbol,name,os));
      const active = new Set();
      for (const [code,down] of events) {
        assert.equal(active.has(code),!down);
        if (down) active.add(code);
        else active.delete(code);
      }
      assert.equal(active.size,0);
      assert.equal(keys.held.size+keys.latched.size,0);
    }
  }
});

test("preview follows the same Unicode and dead-key rules as sending",()=>{
  const {Keys,events}=rig();
  const sample="a\u0301ñ\r\n\t💬💬🎈";
  assert.deepEqual([...Keys.unsupported(sample,"ES","win")],["💬","🎈"]);
  assert.deepEqual([...Keys.unsupported("a\u0301ñ\r\n\t","ES","win")],[]);
  assert.throws(()=>Keys.textPlan(sample,"ES","win"));
  assert.deepEqual([...Keys.unsupported("ñ","US","win")],["ñ"]);
  assert.deepEqual(events,[]);
});
