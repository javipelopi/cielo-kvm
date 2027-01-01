"use strict";
// Generate all public outputs from the same TypeScript as the offline app.
// No network requests or user reports are read while rendering.
const fs=require("node:fs"), path=require("node:path"), vm=require("node:vm");
const assert=require("node:assert/strict");
const ts=require("typescript");
const root=path.resolve(__dirname,"..");
const read=file=>fs.readFileSync(path.resolve(root,file),"utf8");
const js=ts.transpileModule(read("web/capabilities.ts"),{compilerOptions:{
  target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.None,alwaysStrict:true
}}).outputText;
const catalog=vm.runInNewContext(js+"\nCieloCapabilities");
const {profiles,features,releases,clients,resolve,evidence}=catalog;
const supported=profiles.filter(p=>p.baseline);
const latest=releases[0], url="https://cielokvm.com/compatibility/";
const labels={supported:"Supported",conditional:"Requires setup",console:"Local console",unavailable:"Unavailable",unknown:"Unknown"};
const unique=items=>assert.equal(new Set(items).size,items.length,"Duplicate entry in "+items.join(", "));
function validate(){
  unique(features.map(f=>f.id)); unique(profiles.map(p=>p.id)); unique(releases);
  assert(releases.includes(read("release/revision.txt").trim()),"Register the build in the capability catalog.");
  for (const f of features) {
    assert(f.group && f.labels.length===4 && f.labels.every(v=>v.trim()));
    assert(!f.since || catalog.builds.includes(f.since),f.id+" has an unknown release boundary");
    for(const provider of ["gl","jet"]) assert(typeof f[provider]==="boolean" || f[provider]?.trim());
  }
  const limits=[];
  for (const rule of catalog.restrictions) {
    assert(profiles.some(p=>p.id===rule.model) && rule.reason.trim() && rule.ids.length);
    assert(!rule.client || Object.hasOwn(clients,rule.client));
    assert(!rule.release || releases.includes(rule.release));
    assert(!(rule.before && rule.firmware));
    for(const version of [rule.before,rule.firmware])if(version)assert(/^\d{1,3}\.\d{1,3}\.\d{1,3}$/.test(version));
    for(const id of rule.ids) {
      assert(features.some(f=>f.id===id));
      limits.push([id,rule.model,rule.firmware,rule.before,rule.revision,rule.release,rule.client].join("/"));
    }
  }
  unique(limits);
  for(const e of evidence) validateObservation(e);
  unique(evidence.map(e=>[e.issue,e.id,e.model,e.revision,e.firmware,e.release,e.client,e.target,e.extension,e.systemVersion,e.date].join("/")));
}
function validateObservation(e){
  assert.deepEqual(Object.keys(e).sort(),"id source model firmware client release revision target extension systemVersion outcome date issue".split(" ").sort());
  assert(features.some(f=>f.id===e.id) && profiles.some(p=>p.id===e.model));
  assert(releases.includes(e.release) && Object.hasOwn(clients,e.client));
  assert(["community","maintainer","simulation"].includes(e.source) && ["pass","fail"].includes(e.outcome));
  assert(Number.isSafeInteger(e.issue) && e.issue>0 && /^\d{4}-\d\d-\d\d$/.test(e.date) && new Date(e.date).toISOString().slice(0,10)===e.date);
  const version=/^\d{1,3}\.\d{1,3}\.\d{1,3}$/;
  assert(typeof e.firmware==="string" && version.test(e.firmware));
  assert(typeof e.systemVersion==="string" && (!e.systemVersion || version.test(e.systemVersion)));
  assert(typeof e.revision==="string" && (!e.revision || /^\d{1,3}(\.\d{1,3}){0,2}$/.test(e.revision)));
  assert(["mac","win","android","linux","ipad","bios","other"].includes(e.target));
  assert(["","atx-power","dc-power","fingerbot"].includes(e.extension));
}
// Project only reviewed, exact setups onto an allowlist. Ignore free text,
// diagnostics and failed input fields even when the author shared them.
function intake(report,issue,source="community"){
  assert.equal(report.schema,"cielo-tests-v2");assert.equal(report.mode,"hardware");
  assert(["community","maintainer"].includes(source));
  const output=[];
  for(const r of report.results){
    if(!["pass","fail"].includes(r.outcome) || !r.capability || !r.setup || !r.date) continue;
    const {model,firmware,client,release,revision,target,extension,systemVersion}=r.setup;
    if(!model || !firmware || !Object.hasOwn(clients,client)) continue;
    assert((Object.hasOwn(catalog.guided,r.id) && catalog.guided[r.id]===r.capability) ||
      (r.id==="connect" && r.capability==="connection.tailscale") || r.id==="feature:"+r.capability,
      "Check ID does not match capability");
    assert.equal(profiles.find(p=>p.id===model)?.provider,report.model);
    assert.equal(release.replace(/-final$/,""),report.version);
    assert.equal(["apk","play","managed"].includes(client)?"android":"desktop",report.client);
    const e={id:r.capability,source,model,firmware,client,release,revision,target,extension,systemVersion,outcome:r.outcome,date:r.date,issue};
    validateObservation(e);
    output.push(e);
  }
  return output;
}
function setup(p,client="apk",release=latest){return {model:p.id,firmware:p.baseline,client,release};}
function cell(f,p,client="apk",release=latest,brief=false) {
  const {status,reason}=resolve(f.id,setup(p,client,release));
  return labels[status]+(reason && !brief?" · "+reason:"");
}
function outcomes(f,p,release){
  const byResult=new Map();
  for(const [key,client] of Object.entries(clients)){
    const result=cell(f,p,key,release);
    if(!byResult.has(result))byResult.set(result,[]);
    byResult.get(result).push(client);
  }
  return [...byResult].map(([result,names])=>byResult.size===1?result:names.join(", ")+" — "+result).join("<br>");
}
function table(list,models,release,grouped=true){
  const lines=[];let previous=null;
  for(const f of list){
    if(!previous || (grouped && previous!==f.group)){
      if(grouped)lines.push("","## "+f.group,"");
      lines.push("| Feature | "+models.map(m=>grouped && models.length===1?"Support and requirements":m.name).join(" | ")+" |",
        "| --- |"+" --- |".repeat(models.length));
      previous=f.group;
    }
    lines.push("| "+f.name+" | "+models.map(p=>outcomes(f,p,release)).join(" | ")+" |");
  }
  return lines.join("\n");
}
const banner="<!-- Generated by tools/compatibility.cjs. Edit web/capabilities.ts. -->\n";
const intro="Support describes the controls in Cielo. A device can still need a setting, a permission or an accessory. The local console opens the manufacturer’s interface. Unknown means this setup falls outside the documented profile. [Check real hardware results](evidence.md).";
function outputs(){
  const files={};
  const published=features.filter(f=>f.since!=="preview");
  const put=(name,data)=>files[name]=data.trimEnd()+"\n";
  function section(file,body){
    const start="<!-- compatibility:start -->",end="<!-- compatibility:end -->", old=read(file);
    assert(old.split(start).length===2 && old.split(end).length===2);
    put(file,old.slice(0,old.indexOf(start))+start+"\n"+body+"\n"+old.slice(old.indexOf(end)));
  }
  const short=["connection.direct","video.camera","media.writable","media.direct","edid.factory","power.atx","video.privacy","display.ocr"];
  section("README.md","[Compare devices and firmware]("+url+") · [Release history](docs/support/releases.md) · [Hardware reports](docs/support/evidence.md)\n\n"+
    table(short.map(id=>features.find(f=>f.id===id)),supported,latest,false));
  const links=supported.map(p=>"["+p.name+"](support/"+p.id+".md)").join(" · ");
  section("docs/compatibility.md","[Compare your setup]("+url+") · "+links+" · [Changes by release](support/releases.md) · [Hardware reports](support/evidence.md)\n\n"+
    "Cielo "+latest+" · "+published.length+" entries. Platform differences appear in the cells. For a shorter list, [choose your setup and filter by feature]("+url+").\n"+
    table(published,supported,latest)+(catalog.builds.includes("preview")?
      "\n\n### Development build only\n\n[Compare the preview with the latest release]("+url+"#model=gl-rm10&model2=gl-rm10&release=preview&release2="+latest+"&diff=1).\n\n"+
      table(features.filter(f=>f.since==="preview"),supported,"preview",false):""));
  for(const p of supported)put("docs/support/"+p.id+".md",banner+"# "+p.name+" · Cielo "+latest+"\n\n"+p.versionLabel+" "+p.baseline+
    " · [Change versions]("+url+"#model="+p.id+") · [Compare devices](../compatibility.md)\n\n"+intro+"\n"+table(published,[p],latest));
  const changes=[banner+"# Changes by Cielo release","","[Compare any two setups]("+url+")","",
    "The first four snapshots use the published feature guides and changelogs for 0.8.3 through 0.10.0. A snapshot describes the expected controls. See [reviewed checks](evidence.md) for results from specific setups.",""];
  for(const [i,release] of releases.entries()) {
    const older=releases[i+1];
    const changed=features.filter(f=>older && supported.some(p=>outcomes(f,p,release)!==outcomes(f,p,older)));
    const file="v"+release+".md";
    changes.push("## [Cielo "+release+"]("+file+")","",older?
      (changed.length?changed.map(f=>{
        const p=supported.find(p=>outcomes(f,p,release)!==outcomes(f,p,older));
        // Prefer a platform that gained the control over one where only the explanation changed.
        const platforms=Object.keys(clients);
        const client=platforms.find(k=>cell(f,p,k,release,true)!==cell(f,p,k,older,true))
          ?? platforms.find(k=>cell(f,p,k,release)!==cell(f,p,k,older));
        const params=new URLSearchParams({model:p.id,model2:p.id,client,client2:client,release,release2:older,feature:f.id});
        const from=cell(f,p,client,older,true), to=cell(f,p,client,release,true);
        const detail=from===to?"Requirements changed":from+" → "+to;
        return "- "+f.name+" · "+detail+" · [compare with "+older+"]("+url+"#"+params+")";
      }).join("\n"):"No change to the catalogued controls."):"First comparison in this archive.","");
    put("docs/support/"+file,banner+"# Cielo "+release+"\n\n"+supported.map(p=>p.name+" · "+p.versionLabel+" "+p.baseline).join(" / ")+"\n\n[Release notes](https://github.com/javipelopi/cielo-kvm/releases/tag/v"+release+") · [Other versions](releases.md)\n\n"+intro+"\n"+table(published,supported,release));
  }
  put("docs/support/releases.md",changes.join("\n"));
  put("docs/support/evidence.md",banner+"# Reviewed checks\n\nA result applies to the setup listed in its issue. A simulated check cannot verify a hardware feature. [Test your KVM](../hardware-testing.md).\n\n"+
    (evidence.length?evidence.map(e=>"- "+[e.id,e.model,e.revision,e.firmware,e.release,e.client,e.target,e.source,e.outcome,e.date,"[#"+e.issue+"](https://github.com/javipelopi/cielo-kvm/issues/"+e.issue+")"].filter(Boolean).join(" · ")).join("\n"):"No reviewed reports yet."));
  return files;
}
function generate(check){
  validate();
  for(const [file,data] of Object.entries(outputs())) {
    if(check)assert(read(file)===data,"Stale comparison: "+file+". Run npm run compatibility.");
    else {fs.mkdirSync(path.dirname(file),{recursive:true});fs.writeFileSync(file,data);}
  }
  const out="build/pages/compatibility";
  fs.mkdirSync(out,{recursive:true});
  for(const f of ["index.html","compare.css","compare.js"])fs.copyFileSync("site/compatibility/"+f,out+"/"+f);
  fs.writeFileSync(out+"/capabilities.js",js);
  console.log(features.length+" features, "+supported.length+" supported profiles, "+releases.length+" releases.");
}
if(require.main===module){
  if(process.argv[2]==="--review") {
    const [, , ,file,issue,source]=process.argv;
    console.log(JSON.stringify(intake(JSON.parse(read(file)),Number(issue),source),null,2));
  } else generate(process.argv.includes("--check"));
}
module.exports={catalog,validate,validateObservation,intake,outputs};
