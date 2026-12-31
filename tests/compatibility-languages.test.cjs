"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const read = name => fs.readFileSync(path.join(__dirname,"../app/src/main/assets",name+".js"),"utf8");
const {catalog, translate} = vm.runInNewContext(
  read("capabilities") + "\n" + read("compatibility") + "\n({catalog:CieloCapabilities,translate:capabilityReason})"
);

test("Every setup hint, exception and release requirement has all four app languages",()=>{
  const reasons=new Set(catalog.restrictions.map(r=>r.reason));
  for (const row of catalog.features) {
    for (const hint of [row.gl,row.jet]) {
      if (typeof hint==="string" && hint!=="unknown" && hint!=="console") reasons.add(hint);
    }
    for (const profile of catalog.profiles)
      for (const firmware of [profile.baseline,"1.0.0",""])
        for (const client of [...Object.keys(catalog.clients),"android","managed","desktop"])
          for (const release of [...catalog.releases,""]) {
            const {reason}=catalog.resolve(row.id,{model:profile.id,firmware,client,release});
            if (reason) reasons.add(reason);
          }
  }
  for (const reason of reasons) {
    assert.equal(translate(reason,"en"),reason);
    for (const locale of ["es","de","fr"]) {
      const translated=translate(reason,locale);
      assert.ok(translated.trim(),reason);
      assert.notEqual(translated,reason,locale+" missing for "+reason);
      for(const version of reason.match(/\d+\.\d+\.\d+(?:-final)?/g)||[])
        assert.ok(translated.includes(version),locale+" missing version in "+reason);
    }
  }
});
