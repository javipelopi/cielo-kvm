"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const t = require("../app/src/main/assets/tuning.js");

test("Scheduled jiggle follows the start weekday through midnight and stops exactly at end", () => {
  const overnight = {days:[0], start:"21:30", end:"05:15"};
  const at = (day,h,m) => t.scheduled(overnight,new Date(2023,0,day,h,m));
  assert.equal(at(1,5,14),false);
  assert.equal(at(1,21,29),false);
  assert.equal(at(1,21,30),true);
  assert.equal(at(2,0,0),true);
  assert.equal(at(2,5,14),true);
  assert.equal(at(2,5,15),false);
  assert.equal(at(2,22,0),false);
  const day=t.clean().schedule;
  assert.equal(t.scheduled(day,new Date(2023,0,2,9,0)),true);
  assert.equal(t.scheduled(day,new Date(2023,0,2,17,0)),false);
  assert.equal(t.scheduled(day,new Date(2023,0,7,10,0)),false);
});

test("Untrusted preference imports cannot start automation or set unsupported parameters", () => {
  const v=t.clean({angle:-90,buffer:1,fec:100,rate:9000,axis:"danger",armed:true,password:"bad",
    schedule:{start:"09:00",end:"09:00",days:[-4,27,9],idle:-23,active:true}});
  assert.deepEqual(v,t.clean(null));
  assert.deepEqual(t.clean({schedule:{days:[3,2,0,0]}}).schedule.days,[2,3,0]);
});

test("Clockwise video rotation maps all corners back before calibration", () => {
  const lo=-32768,hi=32767;
  assert.deepEqual(t.inverse(90,lo,lo),[lo,hi]);
  assert.deepEqual(t.inverse(180,lo,lo),[hi,hi]);
  assert.deepEqual(t.inverse(270,lo,lo),[hi,lo]);
  for(const x of [lo,0,hi]) for(const y of [lo,0,hi])
    for (const a of [0,90,180,270]) assert.deepEqual(t.inverse((360-a)%360,...t.inverse(a,x,y)),[x,y]);
});

test("Axis and speed are independent, fractional ticks survive and Ctrl swaps both ways", () => {
  assert.deepEqual(t.wheel("y",5,1,3),[1,-3]);
  assert.deepEqual(t.wheel("x",10,1,3),[-2,6]);
  assert.deepEqual(t.wheel("both",20,77,-40),[-127,127]);
  const carry=[0,0];
  for (let i=0;i<4;i++) assert.deepEqual(t.wheel("normal",1,-1,1,carry),[0,0]);
  assert.deepEqual(t.wheel("normal",1,-1,1,carry),[-1,1]);
  assert.equal(t.modKey("ControlRight",true),"MetaRight");
  assert.equal(t.modKey("MetaLeft",true),"ControlLeft");
  assert.equal(t.modKey("MetaLeft",false),"MetaLeft");
});

test("Bitrate measures received video and ignores replaced streams or reset counters", () => {
  const a={id:1,bytesReceived:500000,timestamp:1000}, b={id:1,bytesReceived:1500000,timestamp:3000};
  assert.equal(t.rateMbps(a,b),4);
  assert.equal(t.rateMbps(a,{...b,id:2}),null);
  assert.equal(t.rateMbps(a,{...b,bytesReceived:0}),null);
  assert.equal(t.rateMbps(a,a),null);
});
