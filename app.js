import { FFmpeg } from './vendor/ffmpeg/esm/index.js';
const JSZip = window.JSZip;

const $ = id => document.getElementById(id);
const ffmpeg = new FFmpeg();
let loaded = false, queue = [], busy = false;
const log = msg => { $('log').textContent += '\n' + msg; $('log').scrollTop = $('log').scrollHeight; };
const fmt = n => n < 1024*1024 ? (n/1024).toFixed(0)+' KB' : (n/1024/1024).toFixed(1)+' MB';
function refresh(){
  $('filelist').innerHTML = '';
  queue.forEach((f,i)=>{
    const el=document.createElement('div');el.className='file';
    const left=document.createElement('div');left.textContent=f.file.webkitRelativePath||f.file.name;
    const sm=document.createElement('small');sm.textContent=fmt(f.file.size)+' · '+f.state;left.append(sm);
    const right=document.createElement('span');right.className='status';right.textContent=f.result?'已完成':(f.error?'失败':'待处理');
    el.append(left,right);$('filelist').append(el);
  });
  $('convert').disabled=!queue.length||busy;
  $('clear').disabled=!queue.length||busy;
}
function addFiles(files){
  const existing=new Set(queue.map(x=>x.file.name+'|'+x.file.size));
  for(const file of files){if(!file.name.toLowerCase().endsWith('.flac'))continue;
    const key=file.name+'|'+file.size;if(existing.has(key))continue;
    queue.push({file,state:'等待转换',result:null,error:null});existing.add(key);
  }refresh();
}
const fileInput=$('files');
const dropZone=$('drop');
fileInput.addEventListener('change', e => {
  addFiles(e.currentTarget.files);
  e.currentTarget.value='';
});
for (const eventName of ['dragenter','dragover']) {
  dropZone.addEventListener(eventName, e => {
    e.preventDefault();
    e.stopPropagation();
    if (e.dataTransfer) e.dataTransfer.dropEffect='copy';
    dropZone.classList.add('drag');
  });
}
for (const eventName of ['dragleave','dragend']) {
  dropZone.addEventListener(eventName, e => {
    e.preventDefault();
    dropZone.classList.remove('drag');
  });
}
dropZone.addEventListener('drop', e => {
  e.preventDefault();
  e.stopPropagation();
  dropZone.classList.remove('drag');
  if (e.dataTransfer?.files?.length) addFiles(e.dataTransfer.files);
});
$('clear').onclick=()=>{queue=[];refresh();$('overall').textContent='等待添加文件';$('overallBar').style.width='0%';};

async function loadEngine(){
  if(loaded)return;
  $('overall').textContent='正在加载转换核心…';
  // 所有运行时资源均从项目本地加载，不再请求 CDN。
  // 请先运行 prepare-vendor.bat 生成 vendor 目录中的依赖文件。
  const coreURL = new URL('./vendor/ffmpeg/core/ffmpeg-core.js', import.meta.url).href;
  const wasmURL = new URL('./vendor/ffmpeg/core/ffmpeg-core.wasm', import.meta.url).href;
  const workerURL = new URL('./vendor/ffmpeg/esm/worker.js', import.meta.url).href;
  await ffmpeg.load({coreURL, wasmURL, workerURL});
  loaded=true;log('FFmpeg 转换核心加载完成。');
}
const enc = s => new TextEncoder().encode(s);
function u32be(n){return new Uint8Array([(n>>>24)&255,(n>>>16)&255,(n>>>8)&255,n&255]);}
function syncsafe(n){return new Uint8Array([(n>>21)&127,(n>>14)&127,(n>>7)&127,n&127]);}
function join(parts){let len=parts.reduce((a,b)=>a+b.length,0),out=new Uint8Array(len),p=0;for(const b of parts){out.set(b,p);p+=b.length;}return out;}
function frame(id,payload){return join([enc(id),u32be(payload.length),new Uint8Array(2),payload]);}
function textFrame(id,value){if(!value)return null;return frame(id,join([new Uint8Array([3]),enc(String(value))]));}
function parseFlac(buf){
  const b=new Uint8Array(buf);if(String.fromCharCode(...b.slice(0,4))!=='fLaC')throw Error('不是有效的 FLAC 文件');
  let p=4,meta={},picture=null,done=false;
  while(!done&&p+4<=b.length){
    const h=b[p],type=h&127,len=(b[p+1]<<16)|(b[p+2]<<8)|b[p+3];p+=4;
    if(p+len>b.length)break;const block=b.slice(p,p+len);p+=len;done=!!(h&128);
    if(type===4){
      const v=new DataView(block.buffer,block.byteOffset,block.byteLength);let q=0;
      const vendorLen=v.getUint32(q,true);q+=4+vendorLen;
      const count=v.getUint32(q,true);q+=4;
      for(let i=0;i<count&&q+4<=block.length;i++){
        const n=v.getUint32(q,true);q+=4;const s=new TextDecoder().decode(block.slice(q,q+n));q+=n;
        const k=s.indexOf('=');if(k>0)meta[s.slice(0,k).toUpperCase()]=s.slice(k+1);
      }
    } else if(type===6){
      try{
        const v=new DataView(block.buffer,block.byteOffset,block.byteLength);let q=0;
        const readStr=()=>{const n=v.getUint32(q,false);q+=4;const s=new TextDecoder().decode(block.slice(q,q+n));q+=n;return s;};
        const mime=readStr();readStr();q+=16;
        const n=v.getUint32(q,false);q+=4;const data=block.slice(q,q+n);
        picture={mime:mime||'image/jpeg',data};
      }catch{}
    }
  }
  return {meta,picture};
}
function makeID3(meta,picture){
  const frames=[];
  const map=[['TIT2','TITLE'],['TPE1','ARTIST'],['TALB','ALBUM'],['TPE2','ALBUMARTIST'],['TCON','GENRE'],['TRCK','TRACKNUMBER'],['TDRC','DATE'],['TCOM','COMPOSER'],['TPOS','DISCNUMBER']];
  for(const [id,key] of map){const f=textFrame(id,meta[key]);if(f)frames.push(f);}
  const lyrics=meta.LYRICS||meta.UNSYNCEDLYRICS||meta.DESCRIPTION;
  if(lyrics){const body=join([new Uint8Array([3,0x65,0x6e,0]),enc(lyrics)]);frames.push(frame('USLT',body));}
  if(picture?.data?.length){
    const mime=enc(picture.mime||'image/jpeg'),desc=enc('');
    const body=join([new Uint8Array([0]),mime,new Uint8Array([0,3]),desc,new Uint8Array([0]),picture.data]);
    frames.push(frame('APIC',body));
  }
  const payload=join(frames);return join([enc('ID3'),new Uint8Array([3,0]),syncsafe(payload.length),payload]);
}
async function convertOne(item,index){
  const input='input_'+index+'.flac',output='output_'+index+'.mp3';
  const buf=await item.file.arrayBuffer(),{meta,picture}=parseFlac(buf);
  await ffmpeg.writeFile(input,new Uint8Array(buf));
  await ffmpeg.exec(['-i',input,'-map','0:a:0','-vn','-c:a','libmp3lame','-b:a',$('quality').value,'-map_metadata','-1','-id3v2_version','0',output]);
  const audio=await ffmpeg.readFile(output);
  const tag=makeID3(meta,picture);
  const mp3=join([tag,audio]);
  await ffmpeg.deleteFile(input);await ffmpeg.deleteFile(output);
  return new Blob([mp3],{type:'audio/mpeg'});
}
$('convert').onclick=async()=>{
  if(busy||!queue.length)return;busy=true;refresh();$('log').textContent='开始处理…';
  try{
    await loadEngine();
    const zip=new JSZip(),total=queue.length; const usedNames=new Set();
    for(let i=0;i<total;i++){
      const item=queue[i];item.state='正在转换';refresh();$('overall').textContent=`正在转换 ${i+1}/${total}：${item.file.name}`;
      try{
        const mp3=await convertOne(item,i);
        const relative=$('keepFolders').checked?(item.file.webkitRelativePath||item.file.name).replace(/\.flac$/i,'.mp3'):item.file.name.replace(/\.flac$/i,'.mp3');
        let finalName=relative; let n=2; while(usedNames.has(finalName.toLowerCase())){ finalName=relative.replace(/\.mp3$/i,` (${n++}).mp3`); } usedNames.add(finalName.toLowerCase()); zip.file(finalName,mp3);item.result=true;item.state='转换成功';log('✓ '+item.file.name+' → '+finalName);
      }catch(err){item.error=String(err);item.state='转换失败';log('✗ '+item.file.name+'：'+err);}
      $('overallBar').style.width=((i+1)/total*100)+'%';refresh();
    }
    $('overall').textContent='正在生成 ZIP…';
    const blob=await zip.generateAsync({type:'blob',compression:'DEFLATE',compressionOptions:{level:3}});
    const url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download='FLAC_to_MP3_'+new Date().toISOString().slice(0,10)+'.zip';a.click();setTimeout(()=>URL.revokeObjectURL(url),30000);
    const ok=queue.filter(x=>x.result).length;$('overall').textContent=`完成：${ok}/${total} 个文件已打包`;
    log(`处理结束：成功 ${ok} 个，失败 ${total-ok} 个。ZIP 已生成。`);
  }catch(err){$('overall').textContent='处理失败：'+err;log('错误：'+err);}
  finally{busy=false;refresh();}
};
