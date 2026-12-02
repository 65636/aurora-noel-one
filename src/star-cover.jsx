import { useEffect, useRef, useState } from 'react'
import { Snowflake } from 'lucide-react'
import { random } from './random'

const movingStars = 268
const departureTime = 1300
const worldStartDelay = 520
const fadeTime = 800
const words = [
  { text:'Merry', style:'600' },
  { text:'Christmas', style:'italic 500' },
]
const clamp = value => Math.max(0, Math.min(1, value))
const ease = value => {
  const t = clamp(value)
  return t*t*(3-2*t)
}

function lightSprite(color, core=color, coreWidth=.15) {
  const sprite=document.createElement('canvas')
  sprite.width=sprite.height=40
  const c=sprite.getContext('2d')
  const glow=c.createRadialGradient(20,20,0,20,20,19)
  glow.addColorStop(0,'rgba('+core+',1)')
  glow.addColorStop(coreWidth,'rgba('+core+',.92)')
  glow.addColorStop(.31,'rgba('+color+',.46)')
  glow.addColorStop(.62,'rgba('+color+',.10)')
  glow.addColorStop(1,'rgba('+color+',0)')
  c.fillStyle=glow
  c.fillRect(0,0,40,40)
  return sprite
}

function makeTitle(width,height) {
  const stacked=width<640
  const rows=stacked?words.map(word=>[word]):[words]
  const mask=document.createElement('canvas')
  const c=mask.getContext('2d',{willReadFrequently:true})
  let size=Math.min(stacked?width*.205:width*.139,164,height*(stacked?.19:.24))
  const setFont=word=>{c.font=word.style+' '+size+'px Cormorant, Georgia, serif'}
  const measure=row=>row.reduce((sum,word,i)=>{
    setFont(word)
    return sum+c.measureText(word.text).width+(i?size*.13:0)
  },0)
  const widest=Math.max(...rows.map(measure))
  size*=Math.min(1,width*(stacked?.84:.79)/widest)
  mask.width=Math.ceil(Math.max(...rows.map(measure))+28)
  mask.height=Math.ceil(size*(stacked?2.04:1.2)+18)
  c.fillStyle=c.strokeStyle='#fff'
  c.lineWidth=Math.max(.72,size*.008)
  c.lineJoin='round'
  c.textBaseline='alphabetic'
  rows.forEach((row,index)=>{
    let x=(mask.width-measure(row))/2
    for(const word of row){
      setFont(word)
      const baseline=8+size*(.79+index*.89)
      c.strokeText(word.text,x,baseline)
      c.fillText(word.text,x,baseline)
      x+=c.measureText(word.text).width+size*.13
    }
  })
  const {width:w,height:h}=mask
  const pixels=c.getImageData(0,0,w,h).data
  const rng=random(40351), randomScatter=random(8241), stars=[]
  const spacing=stacked?1.48:Math.max(1.8,Math.min(2.62,size/48))
  for(let row=0;row<h;row+=spacing)for(let col=0;col<w;col+=spacing){
    const x=Math.min(w-1,col+spacing*(.24+rng()*.52))
    const y=Math.min(h-1,row+spacing*(.24+rng()*.52))
    if(pixels[(Math.floor(y)*w+Math.floor(x))*4+3]<85)continue
    const bright=rng(), depth=rng(), highlight=depth>.66 && rng()>.47
    const passesCamera=randomScatter()<.22
    // 按角度交错排开，远离字形后分布在镜头的上下左右。
    const angle=stars.length*2.399963
    const radius=passesCamera?.10+.41*Math.sqrt(randomScatter()):0
    stars.push({
      x:x-w/2,y:y-h/2,depth,size:spacing*(1.62+depth**1.8*1.78+bright*.38),alpha:.78+bright*.21,
      sprite:highlight?2:depth>.39?1:0,phase:rng()*Math.PI*2,rate:1.4+rng()*2.5,
      passesCamera,orbitX:Math.cos(angle)*radius,orbitY:Math.sin(angle)*radius,delay:rng()*95,
    })
  }
  return stars.sort((a,b)=>a.depth-b.depth)
}

export function StarCover({scenePrepared,sceneVisible,onUnlock,onRequest,onEnter,onFinish}) {
  const canvasRef=useRef(null), requested=useRef(false), launchAt=useRef(null)
  const callbacks=useRef({onEnter,onFinish})
  callbacks.current={onEnter,onFinish}
  const [leaving,setLeaving]=useState(false)
  const [departing,setDeparting]=useState(false)

  function begin() {
    if(requested.current)return
    requested.current=true
    onUnlock()
    setLeaving(true)
    onRequest()
  }

  useEffect(()=>{
    if(!leaving || !scenePrepared)return
    if(matchMedia('(prefers-reduced-motion: reduce)').matches){
      callbacks.current.onEnter()
      return
    }
    launchAt.current=performance.now()
    setDeparting(true)
    const timeout=setTimeout(()=>callbacks.current.onEnter(),worldStartDelay)
    return ()=>clearTimeout(timeout)
  },[leaving,scenePrepared])

  useEffect(()=>{
    if(!sceneVisible)return
    if(matchMedia('(prefers-reduced-motion: reduce)').matches){
      callbacks.current.onFinish()
      return
    }
    const timeout=setTimeout(()=>callbacks.current.onFinish(),fadeTime)
    return ()=>clearTimeout(timeout)
  },[sceneVisible])

  useEffect(()=>{
    const canvas=canvasRef.current, c=canvas.getContext('2d')
    if(!c)return
    const reduce=matchMedia('(prefers-reduced-motion: reduce)').matches
    const rng=random(6196), background=Array.from({length:movingStars},()=>({
      x:rng(),y:rng(),depth:rng(),phase:rng()*Math.PI*2,luminance:rng(),tint:rng(),
    }))
    const gold=[
      lightSprite('223,140,44','255,205,123',.22),
      lightSprite('255,188,70','255,237,180',.24),
      lightSprite('255,218,124','255,253,231',.24),
    ]
    const night=[
      lightSprite('83,126,196','152,185,243'),
      lightSprite('136,168,226','208,228,255'),
      lightSprite('220,155,86','255,230,171'),
      lightSprite('136,184,239','233,245,255'),
    ]
    const start=performance.now(), pointer={x:0,y:0,targetX:0,targetY:0}
    let width=0,height=0,letters=[],raf=0,disposed=false

    function paint(now) {
      if(!width||!height)return
      const time=reduce?0:(now-start)/1000
      const elapsed=launchAt.current===null?0:Math.max(0,now-launchAt.current)
      const backgroundFade=1-ease(elapsed/1050)
      const progress=clamp(elapsed/departureTime)
      const cameraAdvance=1.38*progress*(.46+.54*progress)
      const poseTime=launchAt.current===null?time:(launchAt.current-start)/1000
      if(launchAt.current===null){
        pointer.x+=(pointer.targetX-pointer.x)*.065
        pointer.y+=(pointer.targetY-pointer.y)*.065
      }
      c.clearRect(0,0,width,height)
      for(const star of background){
        const nearness=star.depth**2
        const x=star.x*width+pointer.x*(5+nearness*83)+Math.sin(time*.17+star.phase)*(2+nearness*9)
        const drift=((star.y+time*(.002+nearness*.012))%1)-.5
        const y=drift*height+height/2+pointer.y*(4+nearness*59)
        const sprite=star.depth>.81?star.tint>.45?2:3:star.tint>.55?1:0
        const size=1.9+star.depth**3.7*(sprite>1?15:7.6)
        c.globalAlpha=(.29+star.luminance*.40+nearness*.26)*(.73+.27*Math.sin(time*(.8+nearness*.8)+star.phase))*backgroundFade
        c.drawImage(night[sprite],x-size/2,y-size/2,size,size)
      }

      const centerX=width/2, centerY=height/2
      const cx=centerX+pointer.x*11
      const cy=height*(width<640?.445:.458)+pointer.y*8+Math.sin(poseTime*.87)*4
      const focal=Math.max(410,width*.75)
      const yaw=Math.sin(poseTime*.43)*.020+pointer.x*.15
      const pitch=pointer.y*.12
      const layerOffset=width<640?2.3:4
      for(const star of letters){
        const driftTime=Math.max(0,elapsed-star.delay*.56)
        const spread=star.passesCamera?ease(driftTime/620):0
        const dissolve=ease(driftTime/325)
        const startDepth=1.29-star.depth*.43
        const depth=startDepth-cameraAdvance
        if(depth<=.06 || (!star.passesCamera && dissolve===1))continue
        const zoom=startDepth/depth
        const near=star.depth**2
        const layer=star.depth-.5
        const perspective=focal/(focal-(layer*19+star.x*yaw+star.y*pitch))
        const homeX=cx+(star.x+layer*layerOffset+pointer.x*8*near)*perspective
        const homeY=cy+(star.y-layer*layerOffset*.64+pointer.y*6*near)*perspective
        const orbitX=(homeX-centerX)*(1-spread)+star.orbitX*width*spread
        const orbitY=(homeY-centerY)*(1-spread)+star.orbitY*height*spread
        const x=centerX+orbitX*zoom
        const y=centerY+orbitY*zoom
        const twinkle=.5+.5*Math.sin(time*star.rate+star.phase)
        const glint=star.sprite===2?twinkle**12:0
        const size=Math.min(72,star.size*perspective*(1+.46*glint)*zoom)
        if(x<-size || x>width+size || y<-size || y>height+size)continue
        const fade=star.passesCamera?ease((depth-.06)/.31):1-dissolve
        c.globalAlpha=Math.min(1,star.alpha*(.87+.08*near+.15*twinkle)+glint*.39)*fade
        c.drawImage(gold[star.sprite],x-size/2,y-size/2,size,size)
      }
      c.globalAlpha=1
    }

    function animate(now){
      paint(now)
      raf=requestAnimationFrame(animate)
    }
    function resize(){
      width=canvas.clientWidth
      height=canvas.clientHeight
      if(!width||!height)return
      const ratio=Math.min(1.65,devicePixelRatio||1)
      canvas.width=Math.round(width*ratio)
      canvas.height=Math.round(height*ratio)
      c.setTransform(canvas.width/width,0,0,canvas.height/height,0,0)
      letters=makeTitle(width,height)
      paint(performance.now())
    }
    function move(event){
      if(requested.current || reduce || event.pointerType==='touch')return
      pointer.targetX=event.clientX/width-.5
      pointer.targetY=event.clientY/height-.5
    }
    function resetPointer(){
      pointer.targetX=pointer.targetY=0
    }
    const surface=canvas.parentElement
    surface.addEventListener('pointermove',move)
    surface.addEventListener('pointerleave',resetPointer)
    const observer=new ResizeObserver(resize)
    observer.observe(canvas)
    resize()
    if(!reduce)raf=requestAnimationFrame(animate)
    Promise.all(words.map(word=>document.fonts.load(word.style+' 100px Cormorant'))).then(()=>{
      if(!disposed)resize()
    }).catch(()=>{})
    return ()=>{
      disposed=true
      observer.disconnect()
      surface.removeEventListener('pointermove',move)
      surface.removeEventListener('pointerleave',resetPointer)
      cancelAnimationFrame(raf)
    }
  },[])

  return <section className="star-cover" aria-labelledby="star-cover-heading"
    data-leaving={leaving} data-departing={departing} data-scene-visible={sceneVisible}>
    <canvas ref={canvasRef} aria-hidden="true"/>
    <div className="star-cover-brand" aria-hidden="true"><Snowflake size={16} strokeWidth={1.35}/> AURORA NOËL</div>
    <h1 id="star-cover-heading" lang="en">Merry Christmas</h1>
    <button type="button" className="star-cover-enter" disabled={leaving} onClick={begin}>
      <span>点击任意处进入</span>
    </button>
  </section>
}

