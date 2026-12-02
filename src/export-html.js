const maxPhotoEdge=1600
const photoQuality=.84

export function readSharedContent() {
  const content=document.getElementById('aurora-content')
  if(!content?.textContent)return null
  return JSON.parse(content.textContent)
}

async function isAnimatedPhoto(blob) {
  const header=new Uint8Array(await blob.slice(0,24).arrayBuffer())
  const label=offset=>String.fromCharCode(...header.subarray(offset,offset+4))
  if(label(0)==='RIFF' && label(8)==='WEBP') {
    return label(12)==='VP8X' && (header[20]&2)!==0
  }
  if(header[0]!==137 || label(1)!=='PNG\r')return false

  // APNG declares animation before the first image-data chunk.
  for(let offset=8;offset+8<=blob.size;){
    const chunk=new Uint8Array(await blob.slice(offset,offset+8).arrayBuffer())
    const type=String.fromCharCode(...chunk.subarray(4))
    if(type==='acTL')return true
    if(type==='IDAT' || type==='IEND')return false
    offset+=12+new DataView(chunk.buffer).getUint32(0)
  }
  return false
}

async function smallerPhoto(blob) {
  if(await isAnimatedPhoto(blob))return blob
  const url=URL.createObjectURL(blob)
  try {
    const image=new Image()
    image.src=url
    await image.decode()
    const ratio=Math.min(1,maxPhotoEdge/Math.max(image.naturalWidth,image.naturalHeight))
    const canvas=document.createElement('canvas')
    canvas.width=Math.max(1,Math.round(image.naturalWidth*ratio))
    canvas.height=Math.max(1,Math.round(image.naturalHeight*ratio))
    const context=canvas.getContext('2d')
    context.imageSmoothingQuality='high'
    context.drawImage(image,0,0,canvas.width,canvas.height)

    const webp=await new Promise(resolve=>canvas.toBlob(resolve,'image/webp',photoQuality))
    return webp?.type==='image/webp' && webp.size<blob.size?webp:blob
  } finally {
    URL.revokeObjectURL(url)
  }
}

async function photoData(photo) {
  // Photos carried by an earlier export retain their original embedded bytes.
  if(!photo.blob)return photo.url
  const blob=await smallerPhoto(photo.blob).catch(()=>photo.blob)
  return new Promise((resolve,reject)=>{
    const reader=new FileReader()
    reader.onload=()=>resolve(reader.result)
    reader.onerror=()=>reject(reader.error)
    reader.readAsDataURL(blob)
  })
}

export async function downloadSharedHTML({name,message,removed,photos}) {
  if(!window.auroraShareHTML)throw new Error('standalone-required')
  const images=[]
  for(const photo of photos){
    images.push({id:photo.id,name:photo.name,url:await photoData(photo)})
  }
  const id=crypto.randomUUID?.()??Date.now()+'-'+Math.random().toString(36).slice(2)
  const html=window.auroraShareHTML({id,name,message,removed,photos:images})
  const url=URL.createObjectURL(html)
  const link=document.createElement('a')
  link.href=url
  link.download='Merry Christmas.html'
  document.body.append(link)
  link.click()
  link.remove()
  setTimeout(()=>URL.revokeObjectURL(url),60000)
}

