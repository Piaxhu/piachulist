/* Browser-only ZIP canonicalization. Payload slices remain Blob references;
 * at most one compressed entry stream and one 16 MiB part are read at a time.
 * No remote code, libraries, or external upload destinations. */
const LargeWorlds = (()=>{
  const PART=16*1024*1024,MAX=2*1024*1024*1024,MAX_EXPANDED=8*1024*1024*1024;
  const MAX_ENTRY=512*1024*1024,MAX_CD=4*1024*1024,MAX_ENTRIES=50000;
  const check=(condition,message)=>{if(!condition)throw Error(message||'Nieprawidłowa struktura ZIP.');};
  const enc=new TextEncoder(),safeSegment=x=>x.length>0&&x.length<=100&&/^[A-Za-z0-9_. -]+$/.test(x)&&x!=='.'&&x!=='..'&&!/^[ ]|[ .]$/.test(x)&&!/^(con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(x);
  const hex=a=>Array.from(a,x=>x.toString(16).padStart(2,'0')).join('');
  const data=async(blob,offset,length)=>{check(offset>=0&&length>=0&&offset+length<=blob.size);const b=await blob.slice(offset,offset+length).arrayBuffer();check(b.byteLength===length);return new DataView(b);};
  const extra=(a,p,end)=>{while(p<end){check(p+4<=end);const tag=a.getUint16(p,true),n=a.getUint16(p+2,true);check(tag!==1&&tag!==0x9901,'ZIP64 i zaszyfrowane ZIP nie są obsługiwane.');p+=4+n;check(p<=end);}};
  const CRC=Uint32Array.from({length:256},(_,i)=>{for(let j=0;j<8;j++)i=(i>>>1)^((i&1)?0xedb88320:0);return i>>>0;});
  async function checkFile(blob,entry){
    const stream=entry.method===0?blob.stream():blob.stream().pipeThrough(new DecompressionStream('deflate-raw'));
    const reader=stream.getReader();let size=0,crc=0xffffffff,first=[];
    try{for(;;){const {done,value}=await reader.read();if(done)break;size+=value.length;check(size<=entry.plain,'Rozmiar po rozpakowaniu jest niezgodny.');for(let i=0;i<value.length;i++)crc=(crc>>>8)^CRC[(crc^value[i])&255];if(first.length<2)first.push(...value.subarray(0,2-first.length));}}catch(e){await reader.cancel().catch(()=>{});throw e;}finally{reader.releaseLock();}
    check(size===entry.plain&&((crc^0xffffffff)>>>0)===entry.crc,'Uszkodzony plik w ZIP: '+entry.name);
    if(entry.out==='world/level.dat'){check(first[0]===0x1f&&first[1]===0x8b,'level.dat nie jest plikiem GZIP Minecraft.');const inner=entry.method===0?blob.stream():blob.stream().pipeThrough(new DecompressionStream('deflate-raw'));const nbt=inner.pipeThrough(new DecompressionStream('gzip')).getReader();try{const {done,value}=await nbt.read();check(!done&&value[0]===10,'Nieprawidłowy główny tag NBT level.dat.');}finally{await nbt.cancel().catch(()=>{});nbt.releaseLock();}}
  }
  async function canonicalize(file,progress=()=>{}){
    check(file.size>=22&&file.size<=MAX,'ZIP musi mieć od 22 bajtów do 2 GiB.');
    const tailOffset=Math.max(0,file.size-65557),tail=await data(file,tailOffset,file.size-tailOffset);let ep=-1;
    for(let i=tail.byteLength-22;i>=0;i--)if(tail.getUint32(i,true)===0x06054b50&&i+22+tail.getUint16(i+20,true)===tail.byteLength){ep=i;break;}
    check(ep>=0&&tail.getUint16(ep+4,true)===0&&tail.getUint16(ep+6,true)===0,'Nieprawidłowy ZIP lub archiwum wieloczęściowe.');
    const count=tail.getUint16(ep+10,true),cdSize=tail.getUint32(ep+12,true),cdOff=tail.getUint32(ep+16,true);
    check(count>0&&count<=MAX_ENTRIES&&count===tail.getUint16(ep+8,true)&&cdSize<=MAX_CD&&cdOff+cdSize===tailOffset+ep,'Za duży katalog ZIP lub ZIP64.');
    const cd=await data(file,cdOff,cdSize),entries=[],names=new Set();let p=0,expanded=0;
    for(let i=0;i<count;i++){
      check(p+46<=cdSize&&cd.getUint32(p,true)===0x02014b50);const flags=cd.getUint16(p+8,true),method=cd.getUint16(p+10,true),crc=cd.getUint32(p+16,true),packed=cd.getUint32(p+20,true),plain=cd.getUint32(p+24,true),nl=cd.getUint16(p+28,true),xl=cd.getUint16(p+30,true),cl=cd.getUint16(p+32,true),attrs=cd.getUint32(p+38,true),local=cd.getUint32(p+42,true);
      check(p+46+nl+xl+cl<=cdSize&&nl>0&&nl<=240&&cd.getUint16(p+34,true)===0);
      check(!(flags&~0x080e)&&[0,8].includes(method)&&!(method===0&&(flags&6)),'Nieobsługiwane szyfrowanie lub kompresja.');
      const name=String.fromCharCode(...new Uint8Array(cd.buffer,p+46,nl)),dir=name.endsWith('/'),parts=(dir?name.slice(0,-1):name).split('/'),mode=(attrs>>>16)&0xf000;
      check(parts.length<=24&&parts.every(safeSegment),'Niedozwolona ścieżka ZIP: '+name);
      check((mode===0||mode===(dir?0x4000:0x8000))&&(!(attrs&0x10)||dir),'Dowiązania i pliki specjalne są niedozwolone.');
      check(!names.has(name.toLowerCase()),'Powtórzona ścieżka ZIP: '+name);names.add(name.toLowerCase());
      check(plain<=MAX_ENTRY&&(expanded+=plain)<=MAX_EXPANDED&&(!dir||plain===0)&&(method!==0||packed===plain),'Limit rozpakowania: 8 GiB; pojedynczy plik: 512 MiB.');
      extra(cd,p+46+nl,p+46+nl+xl);entries.push({name,parts,dir,flags,method,crc,packed,plain,local,nl});p+=46+nl+xl+cl;
    }
    check(p===cdSize);
    // Finder metadata and Minecraft lock files are not part of the world.
    const skip=e=>e.parts[0]==='__MACOSX'||e.parts.at(-1)==='.DS_Store'||e.parts.at(-1)==='session.lock';
    const files=entries.filter(e=>!e.dir&&!skip(e)),levels=files.filter(e=>e.parts.at(-1)==='level.dat'&&e.parts.length<=2);
    check(levels.length===1,'ZIP powinien zawierać dokładnie jeden świat z level.dat.');
    const root=levels[0].parts.length===2?levels[0].parts[0]:null;
    const outputs=new Set(),spellings=new Map();for(const e of files){check(!root||e.parts[0]===root,'ZIP zawiera pliki spoza jednego świata.');const parts=root?e.parts.slice(1):e.parts;check(parts.length&&parts[0]!=='craftcontrol-config-v1.json','Import nie może zmieniać uprawnień graczy.');e.out='world/'+parts.join('/');check(e.out.length<=240&&e.out.split('/').length<=24&&!outputs.has(e.out.toLowerCase()),'Powtórzona ścieżka po normalizacji.');outputs.add(e.out.toLowerCase());for(let n=1;n<=parts.length;n++){const path='world/'+parts.slice(0,n).join('/'),lower=path.toLowerCase();check(!spellings.has(lower)||spellings.get(lower)===path,'Niejednolita wielkość liter katalogu.');spellings.set(lower,path);}}
    for(const name of outputs){let parent=name;while(parent.includes('/')){parent=parent.slice(0,parent.lastIndexOf('/'));check(!outputs.has(parent),'Plik koliduje z katalogiem.');}}
    // Check local headers and overlapping packed regions even for skipped files.
    let end=0;for(const e of [...entries].sort((a,b)=>a.local-b.local)){
      check(e.local>=end&&e.local+30<=cdOff,'Nakładające się wpisy ZIP.');const h=await data(file,e.local,30);check(h.getUint32(0,true)===0x04034b50&&h.getUint16(6,true)===e.flags&&h.getUint16(8,true)===e.method&&h.getUint16(26,true)===e.nl,'Niezgodny nagłówek ZIP.');
      if(!(e.flags&8))check(h.getUint32(14,true)===e.crc&&h.getUint32(18,true)===e.packed&&h.getUint32(22,true)===e.plain,'Niezgodny rozmiar ZIP.');
      const xl=h.getUint16(28,true),v=await data(file,e.local+30,e.nl+xl);check(String.fromCharCode(...new Uint8Array(v.buffer,0,e.nl))===e.name,'Niezgodna nazwa pliku ZIP.');extra(v,e.nl,e.nl+xl);e.data=e.local+30+e.nl+xl;end=e.data+e.packed;check(end<=cdOff,'Niezgodny zakres ZIP.');
    }
    const local=[],central=[];let offset=0,centralSize=0,done=0;
    // Canonical output contains files only, no extra fields, descriptors, comments,
    // or ZIP64. Keep compressed bytes intact; verify CRC by streaming inflation.
    for(const e of files.sort((a,b)=>a.out<b.out?-1:a.out>b.out?1:0)){
      const packed=file.slice(e.data,e.data+e.packed);await checkFile(packed,e);
      const n=enc.encode(e.out),h=new DataView(new ArrayBuffer(30+n.length));h.setUint32(0,0x04034b50,true);h.setUint16(4,20,true);h.setUint16(6,0x800,true);h.setUint16(8,e.method,true);h.setUint16(12,33,true);h.setUint32(14,e.crc,true);h.setUint32(18,e.packed,true);h.setUint32(22,e.plain,true);h.setUint16(26,n.length,true);new Uint8Array(h.buffer,30).set(n);
      const c=new DataView(new ArrayBuffer(46+n.length));c.setUint32(0,0x02014b50,true);c.setUint16(4,0x0314,true);c.setUint16(6,20,true);c.setUint16(8,0x800,true);c.setUint16(10,e.method,true);c.setUint16(14,33,true);c.setUint32(16,e.crc,true);c.setUint32(20,e.packed,true);c.setUint32(24,e.plain,true);c.setUint16(28,n.length,true);c.setUint32(38,0x81a40000,true);c.setUint32(42,offset,true);new Uint8Array(c.buffer,46).set(n);local.push(h.buffer,packed);central.push(c.buffer);offset+=h.byteLength+e.packed;centralSize+=c.byteLength;done++;progress('Sprawdzanie ZIP',done,files.length);
    }
    check(centralSize<=MAX_CD&&offset+centralSize+22<=MAX,'ZIP po uporządkowaniu przekracza limit.');
    const e=new DataView(new ArrayBuffer(22));e.setUint32(0,0x06054b50,true);e.setUint16(8,files.length,true);e.setUint16(10,files.length,true);e.setUint32(12,centralSize,true);e.setUint32(16,offset,true);return new Blob([...local,...central,e.buffer],{type:'application/zip'});
  }
  // SHA-256 incremental, bounded memory; tested against WebCrypto and Node
  // crypto. WebCrypto's digest() alone is not streaming.
  const K=Uint32Array.from([0x428a2f98,0x71374491,0xb5c0fbcf,0xe9b5dba5,0x3956c25b,0x59f111f1,0x923f82a4,0xab1c5ed5,0xd807aa98,0x12835b01,0x243185be,0x550c7dc3,0x72be5d74,0x80deb1fe,0x9bdc06a7,0xc19bf174,0xe49b69c1,0xefbe4786,0x0fc19dc6,0x240ca1cc,0x2de92c6f,0x4a7484aa,0x5cb0a9dc,0x76f988da,0x983e5152,0xa831c66d,0xb00327c8,0xbf597fc7,0xc6e00bf3,0xd5a79147,0x06ca6351,0x14292967,0x27b70a85,0x2e1b2138,0x4d2c6dfc,0x53380d13,0x650a7354,0x766a0abb,0x81c2c92e,0x92722c85,0xa2bfe8a1,0xa81a664b,0xc24b8b70,0xc76c51a3,0xd192e819,0xd6990624,0xf40e3585,0x106aa070,0x19a4c116,0x1e376c08,0x2748774c,0x34b0bcb5,0x391c0cb3,0x4ed8aa4a,0x5b9cca4f,0x682e6ff3,0x748f82ee,0x78a5636f,0x84c87814,0x8cc70208,0x90befffa,0xa4506ceb,0xbef9a3f7,0xc67178f2]);
  const rot=(n,k)=>(n>>>k)|(n<<(32-k));
  class SHA256{
    constructor(){this.h=Uint32Array.from([0x6a09e667,0xbb67ae85,0x3c6ef372,0xa54ff53a,0x510e527f,0x9b05688c,0x1f83d9ab,0x5be0cd19]);this.buf=new Uint8Array(64);this.w=new Uint32Array(64);this.pos=0;this.length=0;this.ended=false;}
    block(bytes,off){const w=this.w,h=this.h;for(let i=0;i<16;i++){const j=off+4*i;w[i]=(bytes[j]<<24)|(bytes[j+1]<<16)|(bytes[j+2]<<8)|bytes[j+3];}for(let i=16;i<64;i++){const x=w[i-15],y=w[i-2];w[i]=(w[i-16]+(rot(x,7)^rot(x,18)^(x>>>3))+w[i-7]+(rot(y,17)^rot(y,19)^(y>>>10)))>>>0;}
      let [a,b,c,d,e,f,g,j]=h;for(let i=0;i<64;i++){const t1=(j+(rot(e,6)^rot(e,11)^rot(e,25))+((e&f)^(~e&g))+K[i]+w[i])>>>0,t2=((rot(a,2)^rot(a,13)^rot(a,22))+((a&b)^(a&c)^(b&c)))>>>0;j=g;g=f;f=e;e=(d+t1)>>>0;d=c;c=b;b=a;a=(t1+t2)>>>0;}h[0]+=a;h[1]+=b;h[2]+=c;h[3]+=d;h[4]+=e;h[5]+=f;h[6]+=g;h[7]+=j;}
    update(bytes){check(!this.ended);this.length+=bytes.length;let i=0;if(this.pos){const n=Math.min(64-this.pos,bytes.length);this.buf.set(bytes.subarray(0,n),this.pos);this.pos+=n;i+=n;if(this.pos===64){this.block(this.buf,0);this.pos=0;}}for(;i+64<=bytes.length;i+=64)this.block(bytes,i);if(i<bytes.length){this.buf.set(bytes.subarray(i),0);this.pos=bytes.length-i;}return this;}
    digest(){check(!this.ended);this.ended=true;this.buf[this.pos++]=128;if(this.pos>56){this.buf.fill(0,this.pos);this.block(this.buf,0);this.pos=0;}this.buf.fill(0,this.pos,56);const d=new DataView(this.buf.buffer);d.setUint32(56,Math.floor(this.length/0x20000000),false);d.setUint32(60,(this.length*8)>>>0,false);this.block(this.buf,0);return [...this.h].map(n=>n.toString(16).padStart(8,'0')).join('');}
  }
  const sleep=()=>new Promise(r=>setTimeout(r,0));
  async function prepare(file,progress=()=>{}){const zip=await canonicalize(file,progress),hash=new SHA256(),parts=[];for(let offset=0;offset<zip.size;offset+=PART){const bytes=new Uint8Array(await zip.slice(offset,offset+PART).arrayBuffer());hash.update(bytes);parts.push(hex(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes))));progress('Obliczanie SHA-256',Math.min(offset+PART,zip.size),zip.size);await sleep();}return {zip,checksum:hash.digest(),parts};}
  return {MAX,PART,canonicalize,prepare,SHA256};
})();
if(typeof module!=='undefined'&&module.exports)module.exports=LargeWorlds;
