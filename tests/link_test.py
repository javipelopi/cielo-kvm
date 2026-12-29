"""Run after build.sh with Python 3, aiohttp, openssl and the JDK.
Use throwaway HTTP and self-signed HTTPS servers bound only to this machine.
"""
import asyncio
from hashlib import sha256
from os import getenv, pathsep
from pathlib import Path
import ssl
import subprocess
import tempfile
from aiohttp import web

root = Path(__file__).resolve().parents[1]
sdk = Path(getenv('ANDROID_HOME', getenv('ANDROID_SDK_ROOT', '/tmp/cielo-sdk')))
jar = sdk / 'platforms/android-36/android.jar'
cache = Path(getenv('XDG_CACHE_HOME', Path.home() / '.cache')) / 'cielo-kvm'
dependencies = [cache / row.split('/')[-1] for row in (root / 'tools/dependencies.lock').read_text().splitlines()]
if not all(j.is_file() for j in dependencies):
    dependencies = list((sdk/'external').glob('*.jar'))
state = {'mounted':False,'disc':False,'poll':0,'selected':False}
jet_state = {'logouts': [], 'logins': [], 'sockets': []}
gl_tools = {
    'GET /api/info?fields=system': 'info',
    'GET /api/streamer': 'stream',
    'GET /api/system/get_param': 'params',
    'GET /api/system/capability': 'capability',
    'GET /api/atx': 'atx',
    'GET /api/fingerbot/exist': 'finger',
    'GET /api/wol/list': 'wol',
    'GET /api/hid/keymaps': 'keymaps',
    'GET /api/streamer/snapshot?ocr=true': 'ocr',
    'GET /api/fingerbot/click?press_time=500&angle_enum=1': 'fingerClick',
    'POST /api/wol/wake?mac=02:11:22:33:44:55': 'wake',
    'POST /api/atx/click?button=power': 'power',
    'POST /api/atx/click?button=power_long': 'power',
    'POST /api/atx/click?button=reset': 'power',
    'POST /api/streamer/set_params?desired_fps=15&h264_bitrate=500': 'video',
    'POST /api/streamer/set_params?desired_fps=60&h264_bitrate=20000': 'video',
    'POST /api/system/set_param?privacy_enable=true': 'privacy',
    'POST /api/system/set_param?privacy_enable=false': 'privacy',
    'POST /api/streamer/reset': 'resetVideo',
    'POST /api/hid/reset': 'resetHid',
    'POST /api/hid/print?limit=4096&slow=true': 'print',
    'POST /api/hid/print?limit=4096&slow=true&keymap=es-ES': 'print',
}
gl_seen = []

async def serve_jet(r):
    host = r.host.split('.')[0]
    assert not r.query
    assert 'auth_token' not in r.cookies
    key = '__Secure-authToken' if r.secure and host != 'legacy' else 'authToken'
    assert set(r.cookies.keys()).issubset({key})
    cookie = r.cookies.get(key)
    if r.method == 'POST':
        assert r.headers['Origin'] == f'{r.scheme}://{r.host}'
    if r.path == '/device/status':
        assert r.method == 'GET' and not cookie
        if host == 'malformed':
            return web.json_response({'isSetup': 'false'})
        return web.json_response({'isSetup': host != 'new'})
    if r.path == '/device':
        assert r.method == 'GET'
        if host == 'public':
            assert not cookie
            return web.json_response({'authMode':'noPassword'})
        if host == 'mismatch':
            return web.json_response({'authMode':'unknown'})
        if cookie != 'jet-test-session':
            raise web.HTTPUnauthorized()
        return web.json_response({'authMode':'password', 'deviceId':'fixture'})
    if r.path == '/auth/login-local':
        jet_state['logins'].append(host)
        assert r.method == 'POST' and not cookie
        assert r.content_type == 'application/json'
        body = await r.json()
        assert list(body) == ['password']
        if body['password'] == 'invalid':
            raise web.HTTPUnauthorized()
        response = web.json_response({'message':'Login successful'})
        if body['password'] == 'no-cookie':
            return response
        assert body['password'] in ['test', 'bad-cookie']
        value = 'jet-test-session' if body['password'] == 'test' else 'expired'
        response.set_cookie(key, value, httponly=True, secure=r.secure, samesite='Strict')
        return response
    if host == 'public':
        assert not cookie
    else:
        assert cookie == 'jet-test-session'
    if r.path == '/auth/logout':
        assert r.method == 'POST'
        jet_state['logouts'].append(host)
        return web.json_response({'message':'Logout successful'})
    if r.path == '/webrtc/signaling/client':
        assert r.headers['Origin'] == f'{r.scheme}://{r.host}'
        jet_state['sockets'].append(host)
        ws = web.WebSocketResponse()
        await ws.prepare(r)
        async for msg in ws:
            await ws.send_str(msg.data)
        return ws
    raise web.HTTPNotFound()

async def serve(r):
    if not r.host.startswith('test.invalid:'):
        return await serve_jet(r)
    p = r.path
    result = {}
    if p == '/api/auth/check':
        assert 'Cookie' not in r.headers
        raise web.HTTPUnauthorized()
    if p == '/api/auth/logout':
        assert r.cookies.get('auth_token')=='abc' and r.method=='POST'
        state['logout']=state.get('logout',0)+1
        return web.json_response({'ok':True,'result':{}})
    if p.startswith('/api/auth/'):
        values = await r.post()
        assert r.method == 'POST' and 'Cookie' not in r.headers
        if p == '/api/auth/login':
            assert values['user'] == 'admin'
            if values.get('passwd') == 'direct':
                result = {'token':'abc'}
            else:
                assert values['passwd'] == 'test'
                result = {'two_step_required':True, 'two_step_token':'pending'}
        elif p == '/api/auth/two_step_complete':
            assert values['two_step_token'] == 'pending'
            state['poll'] += 1
            result = {'status':'pending'} if state['poll']==1 else {'token':'abc'}
    else:
        assert r.cookies.get('auth_token') == 'abc'
        route = f'{r.method} {r.rel_url}'
        if route in gl_tools:
            gl_seen.append(route)
            action = gl_tools[route]
            if action == 'print':
                assert r.content_type == 'text/plain' and await r.text() == 'Texto á & +'
            payload = 'Lectura OCR' if action == 'ocr' else {'fixture':action}
            return web.json_response({'ok':True, 'result':payload})
        if p in ['/api/ws','/pion/ws']:
            assert 'auth_token' not in r.query
            s = web.WebSocketResponse()
            await s.prepare(r)
            async for msg in s:
                if isinstance(msg.data, bytes):
                    assert msg.data == bytes([0])
                else:
                    await s.send_str(msg.data)
                await s.send_bytes(bytes([255]))
            return s
        if p == '/api/msd':
            result = {'online':True, 'busy':False, 'drive':{'connected':state['disc']},
                      'drive_partition':{'connected':state['mounted']},
                      'storage':{'images':{'safe file.iso':{'size':2000}}}}
        elif p == '/api/msd/partition_connect':
            assert r.method=='POST' and not state['mounted']
            state['mounted']=True
        elif p == '/api/msd/partition_disconnect':
            if r.method=='POST': raise web.HTTPMethodNotAllowed('POST', ['GET'])
            assert r.method=='GET' and state['mounted']
            state['mounted']=False
        elif p == '/api/msd/set_params':
            assert r.method=='POST' and r.query['image']=='safe file.iso' and r.query['rw']=='0' and r.query['cdrom']=='1'
            state['selected']=True
        elif p == '/api/msd/set_connected':
            assert r.method=='POST' and state['selected']
            state['disc']=r.query['connected']=='1'
        elif p == '/api/streamer/set_params':
            assert r.method=='POST' and r.query['gl_webrtc']=='false'
        elif p == '/api/system/otg_functions':
            assert r.method=='POST' and r.query['enable_mic']=='true' and not state['mounted']
        else: raise web.HTTPNotFound()
    return web.json_response({'ok':True,'result':result})

async def test(folder):
    cert, key = folder/'cert.pem', folder/'key.pem'
    subprocess.run(['openssl','req','-x509','-newkey','rsa:2048','-keyout',key,
                    '-out',cert,'-nodes','-days','1','-subj','/CN=test'],check=True,stderr=subprocess.DEVNULL)
    ctx=ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER)
    ctx.load_cert_chain(cert,key)
    pin=sha256(ssl.PEM_cert_to_DER_cert(cert.read_text())).hexdigest()
    app=web.Application()
    app.router.add_route('*','/{tail:.*}',serve)
    runner=web.AppRunner(app)
    await runner.setup()
    site=web.TCPSite(runner,'127.0.0.1',0,ssl_context=ctx)
    await site.start()
    port=runner.addresses[0][1]
    plain_site = web.TCPSite(runner, '127.0.0.1', 0)
    await plain_site.start()
    plain_port = next(addr[1] for addr in runner.addresses if addr[1] != port)
    try:
        # android.jar contains no working org.json implementation on the JVM.
        json = Path(getenv('TEST_JSON_JAR',folder/'json.jar'))
        if not json.is_file():
            subprocess.run(['curl','--proto','=https','-fsSL','https://repo.maven.apache.org/maven2/org/json/json/20250517/json-20250517.jar','-o',json],check=True)
        if sha256(json.read_bytes()).hexdigest() != '3ea61b2a06e31edf1c91134fe9106b0ebb16628be169f3db75bc7a2b06b45796':
            raise ValueError('Unexpected test library')
        cp=pathsep.join(map(str,[folder,json,*dependencies,jar]))
        subprocess.run(['java','-m','jdk.compiler/com.sun.tools.javac.Main','-cp',cp,
                        '-d',folder,root/'app/src/main/java/dev/cielo/kvm/Link.java',
                        root/'app/src/main/java/dev/cielo/kvm/GlTools.java',
                        root/'tests/LinkTest.java'],check=True)
        proc=await asyncio.create_subprocess_exec('java','-cp',cp,'dev.cielo.kvm.LinkTest',str(port),pin,str(plain_port))
        status=await proc.wait()
        if status: raise RuntimeError('LinkTest failed')
        assert state['logout']==2
        assert sorted(gl_seen) == sorted(gl_tools)
        assert jet_state == {'logins': ['jet'] * 4 + ['legacy', 'plain'],
                             'logouts': ['jet', 'legacy', 'plain'],
                             'sockets': ['jet', 'public', 'plain']}
    finally:
        await runner.cleanup()

if __name__=='__main__':
    with tempfile.TemporaryDirectory() as tmp:
        asyncio.run(test(Path(tmp)))
