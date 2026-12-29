"""Verify the pixel orientation of the outgoing camera stream using four colored quadrants."""
from pathlib import Path
from playwright.sync_api import sync_playwright
import os, shutil
with sync_playwright() as pw:
    browser=pw.chromium.launch(executable_path=os.getenv('CHROME_BIN') or shutil.which('chromium'),args=['--no-sandbox'])
    p=browser.new_page()
    p.set_content('<video muted playsinline autoplay></video>')
    p.add_script_tag(path=str(Path(__file__).resolve().parents[1]/'app/src/main/assets/media.js'))
    p.evaluate("""async()=>{
      const input=document.createElement('canvas');input.width=160;input.height=120;
      const c=input.getContext('2d');
      function paint(){
        for (let i=0;i<4;i++) {
          c.fillStyle=['red','lime','blue','white'][i];
          c.fillRect(i%2*80,Math.floor(i/2)*60,80,60);
        }
        requestAnimationFrame(paint);
      }
      paint();
      window.raw=input.captureStream(25);
      window.feed=cameraFeed(raw,{facing:'environment'});
      const v=document.querySelector('video');
      v.srcObject=feed.output; await v.play();
      const out=document.createElement('canvas'); out.width=out.height=40;
      const ctx=out.getContext('2d',{willReadFrequently:true});
      window.corner=()=>{
        ctx.drawImage(v,0,0,40,40);
        let [r,g,b]=ctx.getImageData(10,10,1,1).data;
        return r>170&&g>170&&b>170?'white':r>170?'red':g>170?'green':b>170?'blue':'?';
      };
    }""")
    def expect(name):
        p.wait_for_function("name=>corner()===name",arg=name,timeout=2400)
    for angle,color in enumerate(['red','blue','white','green']):
        p.evaluate("a=>cameraAngle(a,0)",angle)
        expect(color)
    p.evaluate("()=>cameraAngle(3,1)")
    expect('red')
    p.evaluate("()=>{feed.source(raw,{facing:'user'});cameraAngle(1,0)}")
    expect('green')
    p.evaluate("()=>cameraTrim(1)")
    expect('red')
    p.evaluate("()=>{feed.close();raw.getTracks().forEach(t=>t.stop())}")
    browser.close()
    print('OK • four rotation angles, display compensation, front camera, manual correction')
