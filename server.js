const http=require('http'),crypto=require('crypto'),fs=require('fs');
const ADMH=process.env.ADMH||'eaec57066ac1fb12f3dc53b71f7cd621eb40da917a775cd1b589f09cdf408575',BF=process.env.BANFILE||'bans.json',bans=new Map();
try{for(const b of JSON.parse(fs.readFileSync(BF,'utf8')))if(b&&b.u)bans.set(String(b.u),b)}catch(e){}
function saveBans(){try{fs.writeFileSync(BF,JSON.stringify([...bans.values()]))}catch(e){}}
const PORT=process.env.PORT||8080,rooms=new Map();
const srv=http.createServer((q,r)=>{r.end('Endless Siege relay OK v7 (voice+bans, owners protected)\n')});
const G='258EAFA5-E914-47DA-95CA-C5AB0DC85B11';
function frame(op,b){const n=b.length;let h;
if(n<126)h=Buffer.from([128|op,n]);
else if(n<65536){h=Buffer.alloc(4);h[0]=128|op;h[1]=126;h.writeUInt16BE(n,2)}
else{h=Buffer.alloc(10);h[0]=128|op;h[1]=127;h.writeBigUInt64BE(BigInt(n),2)}
return Buffer.concat([h,b])}
function send(c,o){if(c.s.destroyed)return;try{c.s.write(frame(1,Buffer.from(JSON.stringify(o))))}catch(e){}}
function drop(c){if(c.gone)return;c.gone=1;try{c.s.destroy()}catch(e){}
if(c.room){const s=rooms.get(c.room);if(s){s.delete(c);for(const o of s)send(o,{x:c.id});if(!s.size)rooms.delete(c.room)}}}
function adminOp(c,a){c.ab=(c.ab||0);if(c.ab>=10){return}
const h=crypto.createHash('sha256').update(String(a.code||'')).digest('hex');
if(h!==ADMH){c.ab++;send(c,{ae:'bad code'});return}if(a.op=='revoke'){c.adm=0;return}c.adm=1;
const list=()=>send(c,{bl:[...bans.values()].map(b=>({u:b.u,nm:b.nm,at:b.at}))});
if(a.op=='list'){list();return}
if(a.op=='unban'){bans.delete(String(a.u||''));saveBans();list();return}
if(a.op=='ban'&&c.room){const s=rooms.get(c.room);if(s)for(const o of s){if(o.id===String(a.t||'')&&o!==c&&!o.adm){const u=o.u||(o.st&&String(o.st.uid||'').slice(0,16))||'';if(u){bans.set(u,{u,nm:String((o.st&&o.st.nm)||'?').slice(0,28),at:Date.now()});saveBans()}send(o,{ban:1});setTimeout(()=>drop(o),300)}}list()}}
function onMsg(c,t){let m;try{m=JSON.parse(t)}catch(e){return}
if(!m||typeof m!='object')return;
if(m.a&&typeof m.a=='object'){adminOp(c,m.a);return}
if(typeof m.j=='string'&&!c.room){
const code=m.j.slice(0,20);const uu=String(m.u||'').replace(/[^\w\-]/g,'').slice(0,16);if(uu&&bans.has(uu)){send(c,{err:'You are banned from online play'});setTimeout(()=>drop(c),200);return}c.u=uu;
if(!/^[\w\- ]+$/.test(code)){send(c,{err:'bad room code'});return}
let s=rooms.get(code);if(!s){s=new Set();rooms.set(code,s)}
if(s.size>=8){send(c,{err:'room full'});return}
c.room=code;s.add(c);send(c,{id:c.id,ver:7});
for(const o of s)if(o!==c&&o.st)send(c,{p:o.id,d:o.st});
return}
if(typeof m.v=='string'&&c.room){
const nv=Date.now();if(nv-(c.v0||0)>1000){c.v0=nv;c.vn=0}
if(++c.vn>30||m.v.length>1400)return;
const fv=frame(1,Buffer.from(JSON.stringify({p:c.id,v:m.v})));for(const o of rooms.get(c.room))if(o!==c&&!o.s.destroyed&&o.s.writableLength<100000){try{o.s.write(fv)}catch(e){}}
return}
if(m.d&&typeof m.d=='object'&&c.room){
const now=Date.now();if(now-c.t0>1000){c.t0=now;c.n=0}
if(++c.n>40)return;
if(!c.st)c.st={};
for(const k of Object.keys(m.d)){if(k=='__proto__'||k=='constructor')continue;c.st[k]=m.d[k]}
const fr=frame(1,Buffer.from(JSON.stringify({p:c.id,d:m.d})));for(const o of rooms.get(c.room))if(o!==c&&!o.s.destroyed&&o.s.writableLength<200000){try{o.s.write(fr)}catch(e){}}}}
function onData(c,d){
c.buf=Buffer.concat([c.buf,d]);
if(c.buf.length>50000){drop(c);return}
while(c.buf.length>=2){
const b=c.buf;const op=b[0]&15;let ln=b[1]&127,p=2;
if(ln==126){if(b.length<4)return;ln=b.readUInt16BE(2);p=4}
else if(ln==127){if(b.length<10)return;ln=Number(b.readBigUInt64BE(2));p=10}
if(!(b[1]&128)||ln>6000){drop(c);return}
if(b.length<p+4+ln)return;
const key=b.slice(p,p+4);const pl=Buffer.from(b.slice(p+4,p+4+ln));
for(let i=0;i<ln;i++)pl[i]^=key[i&3];
c.buf=b.slice(p+4+ln);
if(op==8){drop(c);return}
if(op==9)c.s.write(frame(10,pl));
else if(op==1&&pl.length)onMsg(c,pl.toString('utf8'))}}
srv.on('upgrade',(req,sock)=>{
const k=req.headers['sec-websocket-key'];
if(!k){sock.destroy();return}
const acc=crypto.createHash('sha1').update(k+G).digest('base64');
sock.write('HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: '+acc+'\r\n\r\n');
const c={s:sock,id:crypto.randomBytes(3).toString('hex'),room:null,st:null,t0:0,n:0,gone:0,buf:Buffer.alloc(0)};
sock.setNoDelay(true);
sock.on('data',d=>onData(c,d));
sock.on('close',()=>drop(c));
sock.on('error',()=>drop(c));
sock.setTimeout(120000,()=>drop(c))});
srv.listen(PORT,()=>console.log('relay on',PORT));
