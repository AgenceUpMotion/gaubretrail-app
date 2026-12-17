// Local QR encoder for private URLs: Model 2, version 10, ECC L, byte mode.
// Version 10 supports 271 bytes. No external service receives the secret URL.
const size=57;
function multiply(a,b){
  let x=0;
  while(b){if(b&1)x^=a;b>>>=1;a=(a<<1)^((a&128)?0x11d:0);}
  return x;
}
function parity(bytes,degree){
  let generator=[1],root=1;
  for(let i=0;i<degree;i++){
    const next=Array(generator.length+1).fill(0);
    generator.forEach((v,j)=>{next[j]^=v;next[j+1]^=multiply(v,root);});
    generator=next;root=multiply(root,2);
  }
  const work=[...bytes,...Array(degree).fill(0)];
  for(let i=0;i<bytes.length;i++){
    const factor=work[i];
    for(let j=0;j<generator.length;j++)work[i+j]^=multiply(generator[j],factor);
  }
  return work.slice(bytes.length);
}
export function privateLinkQr(value){
  // URL.href already serializes non-ASCII characters into ASCII.
  const bytes=Array.from(value,c=>c.charCodeAt(0));
  if(bytes.length>271||bytes.some(b=>b>127))throw Error('Lien trop long ou non compatible avec le QR code.');
  const bits=[];
  const append=(v,n)=>{for(let i=n-1;i>=0;i--)bits.push((v>>>i)&1);};
  append(4,4);append(bytes.length,16);
  for(const byte of bytes)append(byte,8);
  append(0,Math.min(4,274*8-bits.length));
  while(bits.length%8)bits.push(0);
  const data=[];
  for(let i=0;i<bits.length;i+=8)data.push(bits.slice(i,i+8).reduce((a,b)=>(a<<1)|b,0));
  for(let i=0;data.length<274;i++)data.push(i%2?17:236);
  const blocks=[data.slice(0,68),data.slice(68,136),data.slice(136,205),data.slice(205)];
  const ecc=blocks.map(b=>parity(b,18)),code=[];
  for(let i=0;i<69;i++)for(const block of blocks)if(i<block.length)code.push(block[i]);
  for(let i=0;i<18;i++)for(const block of ecc)code.push(block[i]);
  const modules=Array.from({length:size},()=>Array(size).fill(false));
  const reserved=Array.from({length:size},()=>Array(size).fill(false));
  function set(x,y,d){if(x>=0&&y>=0&&x<size&&y<size){modules[y][x]=Boolean(d);reserved[y][x]=true;}}
  for(let i=0;i<size;i++){set(6,i,i%2===0);set(i,6,i%2===0);}
  for(const [x,y] of [[3,3],[size-4,3],[3,size-4]]){
    for(let dy=-4;dy<=4;dy++)for(let dx=-4;dx<=4;dx++){
      const d=Math.max(Math.abs(dx),Math.abs(dy));set(x+dx,y+dy,d!==2&&d!==4);
    }
  }
  const centers=[6,28,50];
  for(const x of centers)for(const y of centers){
    if((x===6&&y===6)||(x===6&&y===50)||(x===50&&y===6))continue;
    for(let dy=-2;dy<=2;dy++)for(let dx=-2;dx<=2;dx++)set(x+dx,y+dy,Math.max(Math.abs(dx),Math.abs(dy))!==1);
  }
  // Format information: L (01), mask 0, BCH (15,5).
  const formatData=8;
  let rem=formatData;
  for(let i=0;i<10;i++)rem=(rem<<1)^((rem>>>9)*0x537);
  const format=((formatData<<10)|rem)^0x5412;
  const bit=(v,i)=>(v>>>i)&1;
  for(let i=0;i<6;i++)set(8,i,bit(format,i));
  set(8,7,bit(format,6));set(8,8,bit(format,7));set(7,8,bit(format,8));
  for(let i=9;i<15;i++)set(14-i,8,bit(format,i));
  for(let i=0;i<8;i++)set(size-1-i,8,bit(format,i));
  for(let i=8;i<15;i++)set(8,size-15+i,bit(format,i));
  set(8,size-8,true);
  rem=10;
  for(let i=0;i<12;i++)rem=(rem<<1)^((rem>>>11)*0x1f25);
  const version=(10<<12)|rem;
  for(let i=0;i<18;i++){
    const a=size-11+i%3,b=Math.floor(i/3);
    set(a,b,bit(version,i));set(b,a,bit(version,i));
  }
  let index=0,up=true;
  for(let right=size-1;right>=1;right-=2){
    if(right===6)right=5;
    for(let row=0;row<size;row++){
      const y=up?size-1-row:row;
      for(let offset=0;offset<2;offset++){
        const x=right-offset;
        if(reserved[y][x])continue;
        const value=index<code.length*8?bit(code[Math.floor(index/8)],7-index%8):0;
        modules[y][x]=Boolean(value^Number((x+y)%2===0));index++;
      }
    }
    up=!up;
  }
  return modules;
}
export function qrPath(matrix){
  return matrix.map((row,y)=>row.map((dark,x)=>dark?'M'+(x+4)+' '+(y+4)+'h1v1h-1z':'').join('')).join('');
}
