import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { deflateSync } from 'node:zlib'
import { build } from 'vite'

const root = fileURLToPath(new URL('..', import.meta.url))
const handAssetsDir = resolve(root, 'public/mediapipe/hands')
const handAssets = [
  ['hands.js', 'text/javascript'],
  ['hands.binarypb', 'application/octet-stream'],
  ['hands_solution_packed_assets_loader.js', 'text/javascript'],
  ['hands_solution_packed_assets.data', 'application/octet-stream'],
  ['hand_landmark_full.tflite', 'application/octet-stream'],
  ['hand_landmark_lite.tflite', 'application/octet-stream'],
  ['hands_solution_simd_wasm_bin.js', 'text/javascript'],
  ['hands_solution_simd_wasm_bin.wasm', 'application/wasm'],
  ['hands_solution_wasm_bin.js', 'text/javascript'],
  ['hands_solution_wasm_bin.wasm', 'application/wasm'],
]
const result = await build({
  root,
  base: '/',
  publicDir: false,
  build: {
    write: false,
    assetsInlineLimit: Infinity,
    cssCodeSplit: false,
    modulePreload: false,
    reportCompressedSize: false,
    rollupOptions: { output: { inlineDynamicImports: true } },
  },
})

const output = result.output
const entry = output.find(file => file.type === 'chunk' && file.isEntry)
const css = output.find(file => file.fileName.endsWith('.css'))
const audio = output.find(file => file.fileName.endsWith('.mp3'))
const icon = output.find(file => file.fileName.endsWith('.png'))
const page = output.find(file => file.fileName === 'index.html')
if (output.length !== 5 || !entry || !css || !audio || !icon || typeof page?.source !== 'string') {
  throw new Error('Expected one entry script, stylesheet, soundtrack, favicon and HTML page.')
}
if (entry.imports.length || entry.dynamicImports.length) {
  throw new Error('Unexpected external import in the standalone script.')
}

const audioUrl = JSON.stringify('/' + audio.fileName)
if (!entry.code.includes(audioUrl)) throw new Error('Could not find the soundtrack URL in the entry script.')
const script = entry.code.replace(audioUrl, 'document.getElementById("aurora-track").dataset.url')
const styles = Buffer.from(css.source)
const javascript = Buffer.from(script)
const header = Buffer.alloc(8)
header.writeUInt32LE(styles.length, 0)
header.writeUInt32LE(javascript.length, 4)

// Encode four bytes in five printable characters. Skipping '<' keeps the
// encoded data safe inside an HTML script element.
function pack(parts) {
  const compressed = deflateSync(Buffer.concat(parts), { level: 9 })
  const padded = Buffer.alloc(Math.ceil(compressed.length / 4) * 4)
  compressed.copy(padded)
  const encoded = Buffer.alloc(padded.length / 4 * 5)
  for (let offset = 0, cursor = 0; offset < padded.length; offset += 4, cursor += 5) {
    let value = padded.readUInt32BE(offset)
    for (let digit = 4; digit >= 0; digit--) {
      const code = value % 85 + 33
      encoded[cursor + digit] = code >= 60 ? code + 1 : code
      value = Math.floor(value / 85)
    }
  }
  return { size: compressed.length, text: encoded.toString('ascii') }
}

const main = pack([header, styles, javascript, audio.source])
const handFiles = await Promise.all(handAssets.map(([name]) => readFile(resolve(handAssetsDir, name))))
const handManifest = handAssets.map(([name,type], index) => [name,type,handFiles[index].length])
const hands = pack(handFiles)

const loader = String.raw`
async function unpack(data){
  const encoded=data.textContent;
  data.textContent='';
  const size=Number(data.dataset.size);
  const groups=new DataView(new ArrayBuffer(Math.ceil(size/4)*4));
  for(let i=0,j=0;i<encoded.length;i+=5,j+=4){
    let value=0;
    for(let digit=0;digit<5;digit++){
      const code=encoded.charCodeAt(i+digit);
      value=value*85+code-(code>60?34:33);
    }
    groups.setUint32(j,value);
  }
  const bytes=new Uint8Array(groups.buffer,0,size);
  const stream=new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate'));
  return new Response(stream).arrayBuffer();
}
(async()=>{
  const content=document.getElementById('aurora-content');
  const snapshot=content.textContent;
  content.textContent='';
  const notices=Array.from(document.childNodes)
    .filter(node=>node.nodeType===8)
    .map(node=>'<!--'+node.data+'-->\n').join('');
  const page=document.documentElement.outerHTML;
  const slot=content.outerHTML;
  const offset=page.indexOf(slot)+slot.indexOf('<'+'/script>');
  window.auroraShareHTML=state=>new Blob([
    '<!doctype html>\n',notices,page.slice(0,offset),
    JSON.stringify(state).replaceAll('<','\\u003c'),page.slice(offset),
  ],{type:'text/html;charset=utf-8'});
  content.textContent=snapshot;
  let handAssets;
  window.auroraLoadHandAssets=()=>handAssets??=unpack(document.getElementById('aurora-hands')).then(payload=>{
    const files={};
    let offset=0;
    for(const [name,type,size] of HAND_MANIFEST){
      files[name]=URL.createObjectURL(new Blob([new Uint8Array(payload,offset,size)],{type}));
      offset+=size;
    }
    return files;
  });
  const data=document.getElementById('aurora-track');
  const payload=await unpack(data);
  const header=new DataView(payload);
  const cssEnd=8+header.getUint32(0,true);
  const scriptEnd=cssEnd+header.getUint32(4,true);
  const decoder=new TextDecoder();
  const style=document.createElement('style');
  style.textContent=decoder.decode(new Uint8Array(payload,8,cssEnd-8));
  document.head.append(style);
  data.dataset.url=URL.createObjectURL(new Blob([new Uint8Array(payload,scriptEnd)],{type:'audio/mpeg'}));
  const script=document.createElement('script');
  script.type='module';
  script.textContent=decoder.decode(new Uint8Array(payload,cssEnd,scriptEnd-cssEnd));
  document.body.append(script);
})().catch(error=>{
  console.error(error);
  document.getElementById('root').textContent='无法打开此文件，请使用最新版 Chrome、Edge、Firefox 或 Safari。';
});
`.replace('HAND_MANIFEST', JSON.stringify(handManifest))
const removeTags = [
  /[ \t]*<script\b[^>]*\bsrc="[^"]+"[^>]*><\/script>\r?\n?/g,
  /[ \t]*<link\b[^>]*\brel="stylesheet"[^>]*>\r?\n?/g,
]
const notice = await readFile(resolve(root, 'LICENSE'), 'utf8')
const fontNotice = await readFile(resolve(root, 'src/assets/OFL-Cormorant-Garamond.txt'), 'utf8')
const handNotice = await readFile(resolve(handAssetsDir, 'LICENSE.txt'), 'utf8')
const dependencyNotices = await Promise.all(['react', 'react-dom', 'three', 'lucide-react']
  .map(async name => name + '\n' + await readFile(resolve(root, 'node_modules', name, 'LICENSE'), 'utf8')))
let html = removeTags.reduce((source, tag) => source.replace(tag, ''), page.source)
html = html.replace('/' + icon.fileName, 'data:image/png;base64,' + Buffer.from(icon.source).toString('base64'))
html = html.replace('</head>', '  <style>html{background:#071420;color:#f9f1df;color-scheme:dark}</style>\n</head>')
html = html.replace('</body>', () => [
  '<script type="application/octet-stream" id="aurora-track" data-size="' + main.size + '">' + main.text + '</script>',
  '<script type="application/octet-stream" id="aurora-hands" data-size="' + hands.size + '">' + hands.text + '</script>',
  '<script type="application/json" id="aurora-content"></script>',
  '<script>' + loader.trim() + '</script>',
  '</body>',
].join('\n'))
const notices = [notice, fontNotice, 'MediaPipe Hands 0.4.1675469240\n' + handNotice, ...dependencyNotices].join('\n')
html = html.replace(/<!doctype html>/i, match => match + '\n<!--\n' + notices.replaceAll('--', '—') + '\n-->')

const dist = resolve(root, 'dist')
await mkdir(dist, { recursive: true })
const filename = resolve(dist, 'Aurora-Noel.html')
await writeFile(filename, html)
console.log('dist/Aurora-Noel.html  ' + (Buffer.byteLength(html) / 1048576).toFixed(2) + ' MiB')

