// Endless Siege relay: dependency-free WebSocket room server. Run: node server.js  (PORT env, default 8080)
const http=require('http'),crypto=require('crypto');
const PORT=process.env.PORT||8080,MAXROOM=8,MAXMSG=6000,rooms=new Map();
const srv=http.createServer((q,r)=>{r.writeHead(200,{'content-type':'text/plain'});r.end('Endless Siege relay OK\n')});
function frame(op,buf){const n=buf.length;let h;if(n<126)h=Buffer.from([0x80|op,n]);else if(n<65536){h=Buffer.alloc(4);h[0]=0x80|op;h[1]=126;h.writeUInt16BE(n,2)}else{h=Buffer.alloc(10);h[0]=0x80|op;h[1]=127;h.writeBigUInt64BE(BigInt(n),2)}return Buffer.concat([h,buf])}
const send=(c,o)=>{if(c.sock.destroyed)return;try{c.sock.write(frame(1,Buffer.from(JSON.stringify(o))))}catch(e){}};
function drop(c){if(c.gone)return;c.gone=1;try{c.sock.destroy()}catch(e){}if(c.room){const s=rooms.get(c.room);if(s){s.delete(c);for(const o of s)send(o,{x:c.id});if(!s.size)rooms.delete(c.room)}}}
function onMsg(c,t){let m;try{m=JSON.parse(t)}catch(e){return}if(!m||typeof m!='object')return;
 if(typeof m.j=='string'&&!c.room){const code=m.j.slice(0,20);if(!/^[\w\- ]+$/.test(code)){send(c,{err:'bad room code'});return}let s=rooms.get(code);if(!s){s=new Set();rooms.set(code,s)}if(s.size>=MAXROOM){send(c,{err:'room full'});return}c.room=code;s.add(c);send(c,{id:c.id});for(const o of s)if(o!==c&&o.st)send(c,{p:o.id,d:o.st});return}
 if(m.d&&typeof m.d=='object'&&c.room){const now=Date.now();if(now-c.t0>1000){c.t0=now;c.n=0}if(++c.n>40)return;c.st=c.st||{};for(const k of Object.keys(m.d)){if(k=='__proto__'||k=='constructor')continue;c.st[k]=m.d[k]}
  for(const o of rooms.get(c.room))if(o!==c)send(o,{p:c.id,d:m.d})}}
srv.on('upgrade',(req,sock)=>{const k=req.headers['sec-websocket-key'];if(!k){sock.destroy();return}
 sock.write('HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: '+crypto.createHash('sha1').update(k+'258EAFA5-E914-47DA-95CA-C5AB0DC85B11').digest('base64')+'\r\n\r\n');
 const c={sock,id:crypto.randomBytes(3).toString('hex'),room:null,st:null,t0:0,n:0,gone:0};let buf=Buffer.alloc(0);sock.setNoDelay(true);
 sock.on('data',d=>{buf=Buffer.concat([buf,d]);if(buf.length>MAXMSG*8){drop(c);return}
  for(;;){if(buf.length<2)break;let op=buf[0]&15,ln=buf[1]&127,p=2;if(ln==126){if
