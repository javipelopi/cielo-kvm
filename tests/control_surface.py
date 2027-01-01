"""Host-side event sequence tests for the production ControlSurface.

Run with python3 tests/control_surface.py and JDK 17+. The narrow Android shims
below simulate MotionEvent delivery and callback scheduling, not Samsung firmware.
"""
from pathlib import Path
from tempfile import TemporaryDirectory
import subprocess

source = Path(__file__).resolve().parents[1]/"app/src/main/java/dev/cielo/kvm/ControlSurface.java"
shims = {
    'android.content.Context': '''
        public boolean spen;
        public Context getPackageManager(){return this;}
        public boolean hasSystemFeature(String name){
            return spen && "com.sec.feature.spen_usp".equals(name);
        }''',
    'android.os.Build': 'public static String MANUFACTURER = "Samsung";',
    'android.graphics.Paint': '''
        public static int ANTI_ALIAS_FLAG=1;
        public Paint(int flags) {}
        public enum Style {FILL,STROKE}
        public enum Align {CENTER}
        public void setStrokeWidth(float x){}
        public void setStyle(Style s){}
        public void setColor(int c){}
        public void setTextSize(float x){}
        public void setTextAlign(Align a){}''',
    'android.graphics.Canvas': '''
        public void drawCircle(float x,float y,float r,Paint p){}
        public void drawRoundRect(float l,float t,float r,float b,float x,float y,Paint p){}
        public void drawText(String s,float x,float y,Paint p){}''',
    'android.view.PointerIcon': '''
        public static final int TYPE_NULL=0, TYPE_DEFAULT=1000;
        public int type;
        public static PointerIcon getSystemIcon(android.content.Context c,int type){
            PointerIcon icon=new PointerIcon(); icon.type=type; return icon;
        }''',
    'android.view.ViewConfiguration': '''
        public static ViewConfiguration get(android.content.Context c){return new ViewConfiguration();}
        public int getScaledTouchSlop(){return 8;}
        public int getScaledDoubleTapSlop(){return 100;}
        public static int getDoubleTapTimeout(){return 300;}
        public static int getLongPressTimeout(){return 400;}''',
    'android.view.InputDevice': '''
        public static final int SOURCE_MOUSE=0x2002, SOURCE_STYLUS=0x4002;
        public static boolean pen, virtual;
        public static int[] getDeviceIds(){ return new int[]{0,1}; }
        public static InputDevice getDevice(int id){return id==0 ? null : new InputDevice();}
        public boolean isVirtual(){return virtual;}
        public boolean supportsSource(int source){return source==SOURCE_STYLUS && pen;}''',
    'android.view.HapticFeedbackConstants':'public static final int LONG_PRESS=0;',
    'android.view.View': '''
        public View(android.content.Context c){}
        public void setWillNotDraw(boolean b){}
        public android.content.Context getContext(){return new android.content.Context();}
        public PointerIcon icon;
        public void setPointerIcon(PointerIcon p){icon=p;}
        public PointerIcon onResolvePointerIcon(MotionEvent e,int index){return icon;}
        public void invalidate(){}
        public int getWidth(){return 1600;}
        public int getHeight(){return 1200;}
        public View getResources(){return this;}
        public View getDisplayMetrics(){return this;}
        public float density=1;
        public void performHapticFeedback(int code){}
        public boolean onTouchEvent(MotionEvent e){return false;}
        public boolean onGenericMotionEvent(MotionEvent e){return false;}
        public boolean onHoverEvent(MotionEvent e){return false;}
        protected void onDetachedFromWindow(){}
        public void onWindowFocusChanged(boolean focus){}
        protected void onSizeChanged(int a,int b,int c,int d){}
        protected void onDraw(android.graphics.Canvas c){}
        public Runnable frame, timer;
        public void postDelayed(Runnable r,long t){timer=r;}
        public void postOnAnimation(Runnable r){frame=r;}
        public void removeCallbacks(Runnable r){if(r==timer)timer=null;if(r==frame)frame=null;}
        public void flushFrame(){if(frame!=null) frame.run();}''',
    'android.view.MotionEvent': '''
        public static final int ACTION_DOWN=0,ACTION_UP=1,ACTION_MOVE=2,ACTION_CANCEL=3,
            ACTION_POINTER_DOWN=5,ACTION_POINTER_UP=6,ACTION_HOVER_MOVE=7,ACTION_SCROLL=8,
            ACTION_HOVER_ENTER=9,ACTION_HOVER_EXIT=10,ACTION_BUTTON_PRESS=11,ACTION_BUTTON_RELEASE=12,
            BUTTON_PRIMARY=1,BUTTON_SECONDARY=2,BUTTON_TERTIARY=4,
            BUTTON_STYLUS_PRIMARY=32,BUTTON_STYLUS_SECONDARY=64,
            TOOL_TYPE_FINGER=1, TOOL_TYPE_STYLUS=2,TOOL_TYPE_MOUSE=3,TOOL_TYPE_ERASER=4,
            AXIS_VSCROLL=9,AXIS_HSCROLL=10;
        public float[] xy;
        public int tool,action,mask,button;
        public long time;
        public float wheel;
        public int getPointerCount(){return xy.length/2;}
        public int getActionMasked(){return action;}
        public int getActionIndex(){return getPointerCount()-1;}
        public int getToolType(int i){return tool;}
        public boolean isFromSource(int source){return tool==TOOL_TYPE_MOUSE;}
        public int getButtonState(){return mask;}
        public int getActionButton(){return button;}
        public float getX(){return xy[0];}
        public float getY(){return xy[1];}
        public float getX(int i){return xy[2*i];}
        public float getY(int i){return xy[2*i+1];}
        public long getEventTime(){return time;}
        public float getAxisValue(int axis){return axis==AXIS_VSCROLL?wheel:0;}''',
}
main = """
package dev.cielo.kvm;
import android.view.MotionEvent;
import android.view.InputDevice;
import android.content.Context;
import android.os.Build;
import static android.view.MotionEvent.*;
import java.util.*;
public class Checks implements ControlSurface.Sink {
    ControlSurface pad=new ControlSurface(new android.content.Context(),this);
    long now=1000;
    int x,y,moves;
    float zoom=1;
    List<String> log=new ArrayList<>();
    public void move(int x,int y){
        this.x=x; this.y=y; moves++;
        if(x < -32768 || x > 32767 || y < -32768 || y > 32767) throw new AssertionError("HID bounds");
    }
    public void wheel(int x,int y){log.add("scroll:"+x+","+y);}
    public void button(String key,boolean down){log.add(key+(down?"+":"-"));}
    public void transform(float zoom,float dx,float dy){
        if(zoom<1 || zoom>5 || !Float.isFinite(dx+dy)) throw new AssertionError("bad transform");
        this.zoom=zoom;
    }
    void fire(int tool,int action,int mask,float... xy) {
        MotionEvent e=new MotionEvent();
        e.tool=tool; e.action=action; e.mask=mask; e.xy=xy;
        e.time=(now+=30); e.button=BUTTON_SECONDARY; e.wheel=1;
        if(action>=ACTION_HOVER_MOVE) pad.onGenericMotionEvent(e); else pad.onTouchEvent(e);
        pad.flushFrame();
    }
    void touch(int action,float... xy){fire(TOOL_TYPE_FINGER,action,0,xy);}
    void expect(String... expected) {
        if (!log.equals(Arrays.asList(expected))) throw new AssertionError(log+" != "+Arrays.toString(expected));
        log.clear();
    }
    void features() {
        Context c = new Context();
        ControlSurface.DeviceFeatures caps = new ControlSurface.DeviceFeatures(c);
        assert caps.samsung && !caps.hasSPen();
        assert caps.json().equals("{\\"samsung\\":true,\\"spen\\":false}");
        InputDevice.pen = InputDevice.virtual = true;
        assert !caps.hasSPen();
        InputDevice.virtual = false;
        assert caps.hasSPen();
        InputDevice.pen = false;
        assert !caps.hasSPen();
        c.spen = true;
        assert new ControlSurface.DeviceFeatures(c).hasSPen();
        // Ignore misleading Samsung features or attached pens on unrelated devices.
        Build.MANUFACTURER = "Other";
        InputDevice.pen = true;
        ControlSurface original = pad;
        pad = new ControlSurface(c,this);
        assert pad.features.json().equals("{\\"samsung\\":false,\\"spen\\":false}");
        pad.setTrackpad(true);
        fire(2,ACTION_HOVER_MOVE,0,750,400);
        assert !pad.stylusKey(true);
        fire(2,211,0,700,400); fire(2,212,0,700,400);
        expect();
        fire(2,ACTION_DOWN,0,750,400); expect("left+");
        assert pad.timer == null && !pad.features.hasSPen();
        fire(2,ACTION_MOVE,0,0,150);
        assert x==-32768 && y==-32768;
        fire(2,ACTION_UP,0,0,150); expect("left-");
        Build.MANUFACTURER = "samsung";
        InputDevice.pen = false;
        pad = original;
        moves = 0;
        System.out.println("OK • Samsung detection, optional S Pen and generic pen input");
    }
    void run() {
        features();
        // 16:9 video in a 1600×1200 frame, with 150 px of matte above and below.
        touch(ACTION_DOWN,50,20); touch(ACTION_UP,50,20);
        assert moves==0; expect();
        fire(3,ACTION_HOVER_MOVE,0,0,150); assert x==-32768 && y==-32768;
        fire(3,ACTION_HOVER_MOVE,0,1599,1049); assert x==32767 && y==32767;
        fire(3,ACTION_DOWN,2,400,500); fire(3,ACTION_BUTTON_PRESS,2,400,500);
        fire(3,ACTION_BUTTON_RELEASE,0,400,500); fire(3,ACTION_UP,0,400,500);
        expect("right+","right-");
        fire(3,ACTION_DOWN,1,100,700); fire(3,ACTION_MOVE,1,2000,0);
        assert x==32767 && y==-32768;
        pad.onWindowFocusChanged(false); pad.releaseAll();
        expect("left+","left-");
        fire(3,ACTION_SCROLL,0,200,500); pad.setNaturalScroll(true); fire(3,ACTION_SCROLL,0,200,500);
        expect("scroll:0,1","scroll:0,-1");
        fire(2,ACTION_HOVER_MOVE,32,750,400); expect();
        assert pad.features.hasSPen();
        fire(2,ACTION_DOWN,32,750,400); fire(2,ACTION_MOVE,0,800,500); fire(2,ACTION_UP,0,800,500);
        expect("right+","right-");
        fire(2,ACTION_DOWN,0,750,500); fire(2,ACTION_CANCEL,0,750,500);
        expect();
        fire(2,ACTION_HOVER_MOVE,0,701,451);
        fire(2,ACTION_BUTTON_PRESS,32,701,451);
        fire(2,ACTION_BUTTON_RELEASE,0,701,451);
        expect("right+","right-");
        fire(2,ACTION_HOVER_MOVE,32,700,420); fire(2,ACTION_HOVER_MOVE,0,700,420);
        expect("right+","right-");
        assert pad.stylusKey(true);
        fire(2,ACTION_BUTTON_PRESS,32,700,420); fire(2,ACTION_BUTTON_RELEASE,0,700,420);
        assert pad.stylusKey(false);
        expect("right+","right-");
        fire(2,ACTION_DOWN,0,750,500); pad.timer.run(); fire(2,ACTION_UP,0,750,500);
        expect("right+","right-");
        fire(2,ACTION_DOWN,0,750,500); fire(2,ACTION_UP,0,750,500);
        expect("left+","left-");
        fire(2,ACTION_DOWN,0,750,500); fire(2,ACTION_MOVE,0,850,500); fire(2,ACTION_UP,0,850,500);
        expect("left+","left-");
        fire(2,ACTION_HOVER_MOVE,32,700,420); pad.onWindowFocusChanged(false);
        assert !pad.stylusKey(false); fire(2,ACTION_BUTTON_RELEASE,0,700,420); expect();
        fire(2,211,0,710,420); fire(2,213,0,800,420); fire(2,212,0,800,420);
        expect("right+","right-");
        fire(2,211,0,710,420); fire(2,214,0,710,420); expect("right+","right-");
        pad.setCameraControl(1200,800,90);
        MotionEvent tap=new MotionEvent();
        tap.xy=new float[]{1230,839}; tap.action=ACTION_DOWN;
        for(int type=1;type<=3;type++){
            tap.tool=type;
            assert !pad.onTouchEvent(tap);
        }
        fire(3,ACTION_BUTTON_PRESS,1,1230,839);
        fire(3,ACTION_BUTTON_RELEASE,0,1230,839);
        expect();
        pad.setCameraControl(0,0,0);
        // The live bar is a WebView control, not part of the remote desktop.
        // Finger, pen, DeX mouse and its extra button events must agree.
        assert !pad.liveKeyboard();
        pad.setLiveKeyboard(true,350,750,900,120);
        assert pad.liveKeyboard();
        tap.xy=new float[]{1210,810};
        int before=moves;
        for(int type=1;type<=3;type++){
            tap.tool=type;
            assert !pad.onTouchEvent(tap);
        }
        assert pad.onResolvePointerIcon(tap,0).type==android.view.PointerIcon.TYPE_DEFAULT;
        tap.action=ACTION_SCROLL;
        assert !pad.onGenericMotionEvent(tap);
        tap.tool=TOOL_TYPE_STYLUS; tap.action=211;
        assert !pad.onTouchEvent(tap);
        fire(3,ACTION_HOVER_MOVE,0,1210,810);
        fire(3,ACTION_BUTTON_PRESS,1,1210,810);
        fire(3,ACTION_BUTTON_RELEASE,0,1210,810);
        fire(3,ACTION_SCROLL,0,1210,810);
        fire(2,ACTION_HOVER_MOVE,32,1210,810);
        assert !pad.stylusKey(true) && moves==before; expect();
        // A remote drag that ends over the bar must still release its button.
        fire(3,ACTION_DOWN,1,1250,810); fire(3,ACTION_UP,0,1210,810);
        expect("left+","left-");
        pad.setLiveKeyboard(true,0,0,0,0);
        assert pad.liveKeyboard() && pad.onResolvePointerIcon(tap,0).type==android.view.PointerIcon.TYPE_NULL;
        touch(ACTION_DOWN,1210,810); touch(ACTION_UP,1210,810);
        expect("left+","left-");
        pad.setLiveKeyboard(false,350,750,900,120);
        assert !pad.liveKeyboard();
        fire(3,ACTION_DOWN,1,1210,810); fire(3,ACTION_UP,0,1210,810);
        expect("left+","left-");
        System.out.println("OK • live keyboard overlay, collapse, drags and direct mode");
        // DeX: mouse, finger, pen, mouse with no change of session.
        fire(3,ACTION_DOWN,1,620,500); fire(3,ACTION_UP,0,620,500);
        touch(ACTION_DOWN,720,500); touch(ACTION_UP,720,500);
        fire(2,ACTION_DOWN,32,800,500); fire(2,ACTION_UP,0,800,500);
        fire(3,ACTION_DOWN,4,900,500); fire(3,ACTION_UP,0,900,500);
        expect("left+","left-","left+","left-","right+","right-","middle+","middle-");
        pad.setLongPen(false);
        fire(2,ACTION_DOWN,0,750,500); expect("left+"); fire(2,ACTION_UP,0,750,500); expect("left-");
        touch(ACTION_DOWN,600,500); touch(ACTION_UP,600,500);
        touch(ACTION_DOWN,600,500); touch(ACTION_MOVE,670,600); touch(ACTION_UP,670,600);
        expect("left+","left-","left+","left-");
        now+=500;
        touch(ACTION_DOWN,800,600); pad.timer.run(); touch(ACTION_UP,800,600);
        expect("right+","right-");
        touch(ACTION_DOWN,600,600); touch(ACTION_POINTER_DOWN,600,600,1000,600);
        touch(ACTION_POINTER_UP,600,600,1000,600); touch(ACTION_UP,600,600);
        expect("right+","right-");
        touch(ACTION_DOWN,600,600); touch(ACTION_POINTER_DOWN,600,600,1000,600);
        touch(ACTION_MOVE,600,550,1000,550); touch(ACTION_POINTER_UP,600,550,1000,550); touch(ACTION_UP,600,550);
        expect("scroll:0,-2");
        touch(ACTION_DOWN,600,600); touch(ACTION_POINTER_DOWN,600,600,1000,600);
        touch(ACTION_MOVE,400,600,1200,600); touch(ACTION_POINTER_UP,400,600,1200,600); touch(ACTION_UP,400,600);
        assert zoom==2; expect();
        fire(3,ACTION_HOVER_MOVE,0,0,600); assert Math.abs(x+16384)<16;
        pad.resetZoom(); assert zoom==1;
        pad.setTrackpad(true); touch(ACTION_DOWN,0,30); int old=x;
        touch(ACTION_MOVE,150,30); touch(ACTION_UP,150,30); assert x>old; expect();
        // Switching to physical mouse input still uses absolute coordinates.
        fire(3,ACTION_HOVER_MOVE,0,0,150); assert x==-32768 && y==-32768;
        touch(ACTION_DOWN,500,700); pad.releaseAll(); assert pad.timer==null; expect();
        System.out.println("OK • ControlSurface event sequences, HID bounds, zoom and cancellation");
    }
    public static void main(String[] args){new Checks().run();}
}
"""
with TemporaryDirectory() as work:
    temp = Path(work)
    for package, body in shims.items():
        pkg, name = package.rsplit(".", 1)
        (temp/f"{name}.java").write_text(f"package {pkg}; public class {name} {{{body}}}",encoding='utf-8')
    (temp/'Checks.java').write_text(main,encoding='utf-8')
    subprocess.run(['java','-m','jdk.compiler/com.sun.tools.javac.Main','-encoding','UTF-8','-d',work,
                    *map(str,temp.glob('*.java')),str(source)],check=True)
    subprocess.run(['java','-ea','-cp',work,'dev.cielo.kvm.Checks'],check=True)
