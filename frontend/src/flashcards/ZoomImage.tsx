import { useEffect, useRef, useState } from 'react'
import { clampZoom, scaleAfterDoubleTap } from './mobile/port/image-zoom'
import { useI18n } from '../i18n'

export default function ZoomImage({ src, name }: { src: string; name: string }) {
  const { t } = useI18n()
  const [open, setOpen] = useState(false), [scale, setScale] = useState(1)
  const dialog = useRef<HTMLDialogElement>(null), drag = useRef<{ x: number; y: number; left: number; top: number } | null>(null)
  const pointers = useRef(new Map<number, {x:number;y:number}>()), pinch = useRef<{ distance:number; scale:number } | null>(null)
  useEffect(() => { if (open) dialog.current?.showModal(); else dialog.current?.close() }, [open])
  return <><button className="cards-image-button" type="button" aria-label={t('flashcards.zoom.enlarge', { name })} onClick={() => { setOpen(true); setScale(1) }}><img src={src} alt={name} loading="lazy" /></button>
    {open && <dialog ref={dialog} className="cards-image-dialog" onCancel={() => setOpen(false)}><header><span>{name}</span><button type="button" onClick={() => setScale(clampZoom(scale - .5))}>−</button><button type="button" onClick={() => setScale(clampZoom(scale + .5))}>+</button><button type="button" onClick={() => setOpen(false)}>{t('flashcards.zoom.close')}</button></header>
      <div className="cards-image-scroll" onWheel={e => setScale(clampZoom(scale + (e.deltaY < 0 ? .25 : -.25)))}
        onPointerDown={e => { const el=e.currentTarget; pointers.current.set(e.pointerId,{x:e.clientX,y:e.clientY}); drag.current={x:e.clientX,y:e.clientY,left:el.scrollLeft,top:el.scrollTop}; el.setPointerCapture(e.pointerId)
          if(pointers.current.size===2){const [a,b]=[...pointers.current.values()];pinch.current={distance:Math.hypot(a.x-b.x,a.y-b.y),scale}}
        }}
        onPointerMove={e => { if(!pointers.current.has(e.pointerId))return; pointers.current.set(e.pointerId,{x:e.clientX,y:e.clientY})
          if(pointers.current.size===2&&pinch.current){const [a,b]=[...pointers.current.values()];setScale(clampZoom(pinch.current.scale*Math.hypot(a.x-b.x,a.y-b.y)/Math.max(1,pinch.current.distance)))}
          else{const p=drag.current;if(p){e.currentTarget.scrollLeft=p.left-e.clientX+p.x;e.currentTarget.scrollTop=p.top-e.clientY+p.y}}
        }} onPointerUp={e => {pointers.current.delete(e.pointerId);pinch.current=null;drag.current=null}} onPointerCancel={() => {pointers.current.clear();pinch.current=null;drag.current=null}}>
        <img draggable={false} src={src} alt={name} style={{ width: `${scale * 100}%`, maxWidth: 'none' }} onDoubleClick={() => setScale(scaleAfterDoubleTap(scale))} />
      </div></dialog>}
  </>
}
