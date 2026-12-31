"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const s = require("../app/src/main/assets/streaming.js");

test("Presets honor both native controls and Comet limits; Jet only receives supported factors", () => {
  const stream={params:{desired_fps:24,h264_bitrate:3000},
    limits:{desired_fps:{min:17,max:45},h264_bitrate:{min:1210.5,max:7840.5}}};
  assert.deepEqual(s.plan("save",1,stream),{kbps:1211,fps:24});
  assert.deepEqual(s.plan("media",1,stream),{kbps:7840,fps:30});
  assert.deepEqual(s.plan("work",1,stream),{kbps:7840,fps:24});
  assert.deepEqual(s.plan("fast",1,stream),{kbps:3500,fps:30});
  assert.deepEqual(s.plan("auto",1,stream),{kbps:4500,fps:30});
  assert.equal(s.plan("custom",0,stream),undefined);
  assert.deepEqual([0,1,2].map(i=>s.plan("auto",i)),[{factor:0.1},{factor:0.5},{factor:1}]);
  assert.deepEqual(s.plan("work",1),{factor:1});
  assert.deepEqual(s.plan("save",1),{factor:0.1});
  stream.limits.desired_fps={min:31,max:48};
  assert.equal(s.plan("media",1,stream),undefined);
  stream.limits={h264_bitrate:{min:25000}};
  assert.equal(s.plan("save",0,stream),undefined);
  stream.limits={};
  stream.params.h264_bitrate=NaN;
  assert.equal(s.plan("auto",1,stream),undefined);
});

test("Loss uses recent packets only; sleep, source changes and idle samples cannot cause an upgrade", () => {
  const a={id:"v",timestamp:1000,packetsLost:400,packetsReceived:5000,bytesReceived:10000};
  const b={id:"v",timestamp:3000,packetsLost:407,packetsReceived:5093,bytesReceived:12000};
  assert.equal(s.packetLoss(a,b),7);
  for (const reset of [{packetsLost:undefined},{packetsLost:0},{id:"other"},{bytesReceived:0},
    {packetsReceived:5001},{timestamp:10000},{timestamp:950}]) {
    assert.equal(s.packetLoss(a,{...b,...reset}),undefined);
  }
  assert.equal(s.packetLoss(undefined,b),undefined);
});

test("Back off after two poor samples, recover after six good ones and wait between changes", () => {
  let history={bad:0,good:0};
  const step=(loss,jitter)=>history=s.evidence(history,loss,jitter);
  assert.equal(s.nextLevel(1,step(3,10),14000),1);
  assert.equal(s.nextLevel(1,step(0,60),14000),0);
  assert.equal(s.nextLevel(1,history,13999),1);
  assert.equal(s.nextLevel(0,history,30000),0);
  step(0,5); step(0,5);
  assert.deepEqual(step(undefined,5),{bad:0,good:0});
  for(let i=0;i<5;i++) assert.equal(s.nextLevel(1,step(0,5),20000),1);
  assert.equal(s.nextLevel(1,step(0.4,10),20000),2);
  assert.equal(s.nextLevel(2,history,20000),2);
  assert.deepEqual(step(1,20),{bad:0,good:0});
});
