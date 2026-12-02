import { useEffect, useId, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import {
  Aperture, ArrowUpRight, CircleHelp, Hand, ImagePlus, Images,
  Mouse, Music2, Pause, PenLine, Play, Settings2, Share2, Snowflake, Sparkles, Trash2,
  TreePine, Upload, X,
} from 'lucide-react'
import { dateCountdown, defaultPhotos, localRead, localWrite, photoStorage } from './data'
import { defaultTrack, useSound } from './sound'
import { HandController } from './hand'
import { idleHand } from './hand-gesture'
import { createWorld } from './scene'
import { StarCover } from './star-cover'
import { downloadSharedHTML, readSharedContent } from './export-html'
import './styles.css'

const lite=new URLSearchParams(location.search).has('lite')
const initialSettings={
  particles:lite?1500:6000,boxes:lite?80:220,bells:lite?80:220,
  primary:'#ffd98a',accent:'#ff5964',box1:'#a02a41',box2:'#2d7561',bellColor:'#f2c14e',
}
const shared=readSharedContent()
const scope=shared?':'+shared.id:''
const storageKeys={name:'aurora-noel:name'+scope,message:'aurora-noel:message'+scope,removed:'ct_removed_defaults'+scope}
const defaultMessage='愿今夜的星光，落在你身旁。'

function Countdown() {
  const [now,setNow]=useState(()=>new Date())
  useEffect(()=>{
    const timer=setInterval(()=>setNow(new Date()),1000)
    return ()=>clearInterval(timer)
  },[])
  const {festive,values}=dateCountdown(now)
  return <div className="countdown" aria-label="圣诞倒计时">
    <div className="countdown-label"><span/>{festive?'今天是圣诞节':'距离圣诞节'}<span/></div>
    <div className="countdown-digits">
      {values.map((value,index)=><div className="countdown-unit" key={index}>
        <strong>{String(value).padStart(2,'0')}</strong><span>{['天','时','分','秒'][index]}</span>
      </div>)}
    </div>
  </div>
}

function FileButton({ accept, multiple, onFiles, children, className='' }) {
  const input=useRef(null)
  return <>
    <button type="button" className={'secondary '+className} onClick={()=>input.current?.click()}>{children}</button>
    <input tabIndex={-1} hidden type="file" ref={input} accept={accept} multiple={multiple} onChange={event=>{
      onFiles(Array.from(event.target.files??[]))
      event.target.value=''
    }}/>
  </>
}

function Color({label,value,onChange}) {
  return <label className="color-control">
    <span>{label}</span>
    <input type="color" aria-label={label} value={value} onChange={e=>onChange(e.target.value)}/>
  </label>
}
function Range({label,value,min,max,step,onChange}) {
  const id=useId()
  return <div className="range-control">
    <span><label htmlFor={id}>{label}</label><output htmlFor={id}>{value.toLocaleString('zh-CN')}</output></span>
    <input id={id} type="range" min={min} max={max} step={step} value={value} onChange={e=>onChange(Number(e.target.value))}/>
  </div>
}

function Settings({settings,setSettings,mode,setMode,sound}) {
  const set=(key,value)=>setSettings(previous=>({...previous,[key]:value}))
  return <>
    <section className="panel-section">
      <h3>圣诞音乐</h3>
      <div className="track">
        <button type="button" className="track-play" data-sound-toggle aria-label={sound.playing?'暂停音乐':'播放音乐'} onClick={sound.toggle}>
          {sound.playing?<Pause size={17}/>:<Play size={17}/>}
        </button>
        <div className="track-meta"><span>当前曲目</span><strong title={sound.title}>{sound.title}</strong></div>
      </div>
      {sound.failed&&<p className="notice" role="status">曲目无法播放，请试试其他音频文件。</p>}
      <FileButton accept="audio/*" onFiles={files=>sound.upload(files[0])}><Upload size={15}/> 上传本地音乐</FileButton>
    </section>
    <section className="panel-section">
      <h3>展示模式</h3>
      <div className="segmented" aria-label="展示模式">
        <button onClick={()=>setMode('tree')} aria-pressed={mode==='tree'}><TreePine size={15}/> 圣诞树</button>
        <button onClick={()=>setMode('float')} aria-pressed={mode==='float'}><Sparkles size={15}/> 星光漂浮</button>
      </div>
    </section>
    <section className="panel-section">
      <h3>星光粒子</h3>
      <Range label="粒子数量" min={1000} max={10000} step={500} value={settings.particles} onChange={value=>set('particles',value)}/>
      <div className="colors">
        <Color label="主色" value={settings.primary} onChange={value=>set('primary',value)}/>
        <Color label="点缀色" value={settings.accent} onChange={value=>set('accent',value)}/>
      </div>
    </section>
    <section className="panel-section">
      <h3>礼物盒与彩球</h3>
      <Range label="礼物盒数量" min={0} max={600} step={1} value={settings.boxes} onChange={value=>set('boxes',value)}/>
      <Range label="彩球数量" min={0} max={600} step={1} value={settings.bells} onChange={value=>set('bells',value)}/>
      <div className="colors">
        <Color label="礼盒主色" value={settings.box1} onChange={value=>set('box1',value)}/>
        <Color label="礼盒点缀" value={settings.box2} onChange={value=>set('box2',value)}/>
        <Color label="彩球主色" value={settings.bellColor} onChange={value=>set('bellColor',value)}/>
      </div>
    </section>
  </>
}

const titles={settings:'圣诞布置',gallery:'回忆相册',name:'编辑祝福',help:'操作指南'}
function Panel({kind,close,children}) {
  const ref=useRef(null)
  useEffect(()=>{
    const dialog=ref.current
    if(!dialog.open)dialog.showModal()
    return ()=>{if(dialog.open)dialog.close()}
  },[])
  return <dialog className="panel" ref={ref} aria-labelledby="panel-title"
    onCancel={event=>{event.preventDefault();close()}}
    onClick={event=>{if(event.target===event.currentTarget)close()}}>
    <div className="panel-inner">
      <header className="panel-heading">
        <h2 id="panel-title">{titles[kind]}</h2>
        <button type="button" className="icon-button" aria-label="关闭面板" onClick={close}><X size={19}/></button>
      </header>
      <div className="panel-content">{children}</div>
    </div>
  </dialog>
}

function BlessingForm({name,message,onSave,onClose}) {
  const [draftName,setDraftName]=useState(name)
  const [draftMessage,setDraftMessage]=useState(message)
  const field=useRef(null)
  useEffect(()=>{field.current?.focus()},[])
  const nextName=()=>draftName.trim().replace(/\s+/g,' ')
  const nextMessage=()=>draftMessage.trim().replace(/\s+/g,' ')||defaultMessage
  const preview=(nextName()?nextName()+'，':'')+nextMessage()
  return <div className="blessing-form">
    <section className="panel-section">
      <h3>祝福对象</h3>
      <input ref={field} className="text-field" value={draftName} maxLength={24}
        placeholder="输入名字（可留空）" autoComplete="off" onChange={event=>setDraftName(event.target.value)}/>
      <h3 className="field-title">祝福语</h3>
      <textarea className="text-field" value={draftMessage} maxLength={60} rows={3}
        placeholder="写下想对朋友说的话" onChange={event=>setDraftMessage(event.target.value)}/>
      <p className="name-preview">{preview}</p>
      <div className="name-actions">
        <button type="button" className="secondary" onClick={()=>{onSave({name:nextName(),message:nextMessage()});onClose()}}>
          保存祝福
        </button>
      </div>
    </section>
  </div>
}

function Gallery({items,upload,remove,notice}) {
  return <div className="gallery-panel">
    <p>添加照片后，相框会出现在树旁。照片仅保存在当前浏览器。</p>
    <FileButton accept="image/jpeg,image/png,image/webp" multiple onFiles={upload}><ImagePlus size={16}/> 上传照片</FileButton>
    {notice&&<p className="notice" role="status">{notice}</p>}
    <div className="gallery-grid">
      {items.map(item=><figure className="gallery-tile" key={item.id}>
        <img src={item.url} alt={item.name} loading="lazy"/>
        <button type="button" className="remove-photo" aria-label={'删除 '+item.name} onClick={()=>remove(item)}><Trash2 size={15}/></button>
      </figure>)}
    </div>
    {!items.length&&<p className="gallery-empty">相册里还没有照片。</p>}
  </div>
}

function Help() {
  return <div className="help-list">
    <p><Mouse size={19}/><span><strong>旋转和缩放</strong>拖动画面旋转，滚轮或双指缩放。</span></p>
    <p><Sparkles size={19}/><span><strong>星光绽放</strong>按住画面让星光散开，松手后回到树上。</span></p>
    <p><Images size={19}/><span><strong>查看照片</strong>用鼠标悬停或在触屏上轻点相框可翻转拉近。使用手势时，将光标移到相框上，再捏合拇指和食指展开，分开手指放回。</span></p>
    <p><Hand size={19}/><span><strong>手势控制</strong>开启摄像头后，用食指移动光标，张开手掌或捏合绽放星光。</span></p>
  </div>
}

function App() {
  const [prepareScene,setPrepareScene]=useState(false)
  const [scenePrepared,setScenePrepared]=useState(false)
  const [sceneVisible,setSceneVisible]=useState(false)
  const [coverVisible,setCoverVisible]=useState(true)
  const [name,setName]=useState(()=>localRead(storageKeys.name,shared?.name??''))
  const [message,setMessage]=useState(()=>localRead(storageKeys.message,shared?.message??defaultMessage))
  const [panel,setPanel]=useState(null)
  const [tracking,setTracking]=useState(false)
  const [cameraStatus,setCameraStatus]=useState('off')
  const [mode,setMode]=useState('tree')
  const [settings,setSettings]=useState(initialSettings)
  const [status,setStatus]=useState('idle')
  const [sceneReady,setSceneReady]=useState(false)
  const [error,setError]=useState(false)
  const [defaults]=useState(defaultPhotos)
  const [removed,setRemoved]=useState(()=>localRead(storageKeys.removed,shared?.removed??[]))
  const [uploads,setUploads]=useState([])
  const [galleryReady,setGalleryReady]=useState(false)
  const [photoTasks,setPhotoTasks]=useState(0)
  const [sharing,setSharing]=useState(false)
  const [shareNotice,setShareNotice]=useState('')
  const [notice,setNotice]=useState('')
  const view=useRef(null), world=useRef(null), hand=useRef(idleHand), audio=useRef(0), photoUrls=useRef(new Set())
  const sound=useSound(audio)
  const embedded=(shared?.photos??[]).filter(item=>!removed.includes(item.id))
  const photos=[...defaults.filter(item=>!removed.includes(item.id)),...embedded,...uploads]
  const shareDisabled=!galleryReady||photoTasks>0||sharing
  const sceneSettings=useRef(null)
  sceneSettings.current={settings,photos,mode}

  useEffect(()=>{
    let cancelled=false
    photoStorage('getAll',undefined,scope).then(items=>{
      if(cancelled)return
      const stored=items.map(item=>{
        const url=URL.createObjectURL(item.blob)
        photoUrls.current.add(url)
        return {...item,url}
      })
      setUploads(current=>{
        const active=new Set(current.map(item=>item.id))
        return [...stored.filter(item=>!active.has(item.id)),...current]
      })
    }).catch(()=>{}).finally(()=>{
      if(!cancelled)setGalleryReady(true)
    })
    return ()=>{
      cancelled=true
      for(const url of photoUrls.current)URL.revokeObjectURL(url)
      photoUrls.current.clear()
    }
  },[])

  useEffect(()=>{
    let idle
    const timer=setTimeout(()=>{
      if(window.requestIdleCallback)idle=window.requestIdleCallback(()=>setPrepareScene(true),{timeout:650})
      else setPrepareScene(true)
    },220)
    return ()=>{
      clearTimeout(timer)
      if(idle!==undefined)window.cancelIdleCallback(idle)
    }
  },[])

  useEffect(()=>{
    if(!prepareScene)return
    try {
      const latest=sceneSettings.current
      world.current=createWorld(view.current,{lite,config:latest.settings,hand,audio,onPrepared:()=>setScenePrepared(true),onFirstFrame:()=>setSceneVisible(true),onStatus:next=>{
        setStatus(next)
        if(next==='idle')setSceneReady(true)
      }})
      world.current.photos(latest.photos)
      world.current.setMode(latest.mode)
    }catch(error){
      console.error(error)
      setError(true)
      setScenePrepared(true)
      setSceneReady(true)
    }
    return ()=>{world.current?.dispose();world.current=null}
  },[prepareScene])
  useEffect(()=>{world.current?.config(settings)},[settings])
  useEffect(()=>{world.current?.setMode(mode)},[mode])
  useEffect(()=>{world.current?.photos(photos)},[defaults,removed,uploads])

  async function uploadPhotos(files) {
    const valid=files.filter(file=>['image/jpeg','image/png','image/webp'].includes(file.type)
      ||(!file.type&&/\.(jpe?g|png|webp)$/i.test(file.name)))
    if(!valid.length){if(files.length)setNotice('请选择 JPG、PNG 或 WEBP 格式的照片。');return}
    setPhotoTasks(current=>current+1)
    try {
      const results=await Promise.all(valid.map(async file=>{
        const preview=URL.createObjectURL(file)
        try{
          const image=new Image()
          image.src=preview
          await image.decode()
        }catch{
          URL.revokeObjectURL(preview)
          return null
        }
        const record={id:crypto.randomUUID?.()??Date.now()+'-'+Math.random().toString(36).slice(2),name:file.name,blob:file}
        let persisted=true
        try{await photoStorage('put',record,scope)}catch{persisted=false}
        photoUrls.current.add(preview)
        return {...record,url:preview,persisted}
      }))
      const pictures=results.filter(Boolean)
      setUploads(current=>[...current,...pictures])
      setNotice(pictures.length!==files.length?'部分文件无法作为照片读取。':pictures.some(item=>!item.persisted)?'浏览器未能保存部分照片，刷新后可能丢失。':'')
    }finally{
      setPhotoTasks(current=>current-1)
    }
  }
  async function deletePhoto(item) {
    if(item.default||!item.blob) {
      setRemoved(current=>{
        const next=[...current,item.id]
        localWrite(storageKeys.removed,next)
        return next
      })
      return
    }
    setPhotoTasks(current=>current+1)
    try{
      if(item.persisted!==false)await photoStorage('delete',item.id,scope)
      setUploads(current=>current.filter(photo=>photo.id!==item.id))
      photoUrls.current.delete(item.url)
      URL.revokeObjectURL(item.url)
    }catch{
      setNotice('照片未能删除，请重试。')
    }finally{
      setPhotoTasks(current=>current-1)
    }
  }
  function saveBlessing(next) {
    const value=(next.name||'').trim().replace(/\s+/g,' ')
    const wish=(next.message||'').trim().replace(/\s+/g,' ')||defaultMessage
    setName(value)
    setMessage(wish)
    localWrite(storageKeys.name,value)
    localWrite(storageKeys.message,wish)
  }
  async function shareBlessing(blessing) {
    setSharing(true)
    setShareNotice('')
    try{
      await downloadSharedHTML({...blessing,removed,photos:[...embedded,...uploads]})
    }catch(error){
      setShareNotice(error.message==='standalone-required'?'请打开打包后的 HTML 文件再分享。':'下载失败，请重试。')
    }finally{
      setSharing(false)
    }
  }
  function toggleHand() {
    setCameraStatus(tracking?'off':'loading')
    setTracking(!tracking)
  }
  const musicLabel=sound.playing?'暂停音乐':sound.blocked?'点击播放音乐':'播放音乐'
  const statusLabel={idle:'静待星光',burst:'绽放',hover:'悬停'}[status]
  return <div className="app" data-lite={lite} onClickCapture={event=>{
    if(sceneReady && !coverVisible && !event.target.closest('[data-sound-toggle]'))sound.unlock()
  }}>
    <audio ref={sound.element} src={defaultTrack} crossOrigin="anonymous" preload="auto" loop/>
    <div className="scene-view" data-covered={coverVisible} data-reveal={sceneVisible}>
      <div className="world" ref={view}/>
      <div className="scene-shade" aria-hidden="true"/>
    </div>
    <div className="scene-ui" inert={!sceneReady}>
      <header className="topbar">
        <div className="brand"><div className="brand-icon"><Snowflake size={23} strokeWidth={1.35}/></div><span>Aurora <em>Noël</em></span></div>
        <div className="header-actions">
          <div className="status" data-active={status!=='idle'} aria-live="polite">
            <span className="status-dot"/><span>{mode==='tree'?'圣诞树':'星光漂浮'}</span><i/><span>{statusLabel}</span>{lite&&<small>LITE</small>}
          </div>
          <button type="button" className="icon-button music-toggle" data-sound-toggle aria-label={musicLabel}
            title={musicLabel} onClick={sound.toggle} aria-pressed={sound.playing}>
            {sound.playing?<Pause size={17}/>:<Music2 size={19}/>}
          </button>
        </div>
      </header>
      <main className="hero">
        <div className="hero-copy">
          <h1 lang="en">Merry <em>Christmas</em></h1>
          <p className={'hero-wish'+(name?' is-personal':'')}>
            {name?<><strong>{name}</strong>，{message}</>:message}
          </p>
          <div className="hero-actions">
            <Countdown/>
            <button type="button" className="name-button" onClick={()=>setPanel('name')}>
              <PenLine size={13}/>{name?'编辑祝福':'定制祝福'}<ArrowUpRight size={12} className="name-arrow"/>
            </button>
          </div>
        </div>
      </main>
      <nav className="dock" aria-label="场景工具">
        <button onClick={()=>setPanel('settings')}><Settings2 size={20}/><span>圣诞布置</span></button>
        <button onClick={()=>setPanel('gallery')}><Images size={20}/><span>回忆相册</span></button>
        <button type="button" onClick={toggleHand} aria-pressed={tracking} data-camera={cameraStatus}>
          <Hand size={20}/><span>手势控制</span>
        </button>
        <button type="button" disabled={shareDisabled} aria-busy={sharing} onClick={()=>shareBlessing({name,message})}>
          <Share2 size={20}/><span>分享给朋友</span>
        </button>
      </nav>
      {shareNotice&&<p className="share-notice notice" role="status">{shareNotice}</p>}
      <footer className="footer">
        <div className="quick-hints">
          <span><Mouse size={15}/><span className="mouse-text">拖动旋转 · 滚轮缩放</span><span className="touch-text">拖动旋转 · 双指缩放</span></span>
          <i/>
          <span><Sparkles size={15}/>按住绽放</span>
        </div>
        <button className="help-button" onClick={()=>setPanel('help')}><CircleHelp size={17}/><span>操作指南</span></button>
      </footer>
    </div>
    {tracking&&<HandController currentHand={hand} onStatus={setCameraStatus}/>}
    {error&&<div className="world-error" role="alert"><Aperture size={21}/> 当前设备无法打开 3D 场景。请检查浏览器的 WebGL 支持。<a href="?lite">试用轻量模式</a></div>}
    {panel&&<Panel key={panel} kind={panel} close={()=>setPanel(null)}>
      {panel==='settings'&&<Settings settings={settings} setSettings={setSettings} mode={mode} setMode={setMode} sound={sound}/>}
      {panel==='gallery'&&<Gallery items={photos} upload={uploadPhotos} remove={deletePhoto} notice={notice}/>}
      {panel==='name'&&<BlessingForm name={name} message={message} onSave={saveBlessing} onClose={()=>setPanel(null)}/>}
      {panel==='help'&&<Help/>}
    </Panel>}
    {coverVisible&&<StarCover scenePrepared={scenePrepared} sceneVisible={sceneVisible} onUnlock={sound.unlock}
      onRequest={()=>setPrepareScene(true)} onEnter={()=>{
        if(world.current)world.current.start()
        else setSceneVisible(true)
      }} onFinish={()=>setCoverVisible(false)}/>}
  </div>
}
createRoot(document.getElementById('root')).render(<App/>)
