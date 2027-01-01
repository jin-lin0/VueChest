import { paint } from './finish'
import { Carving, type Point } from './geometry'
import { BufferAttribute, BufferGeometry } from 'three'

// Millimetres in the head joint's local frame. The silhouette and the
// midsagittal profile are independent so a narrow jaw still has a chin.
type Section = [height: number, halfWidth: number, side: number, front: number, rise: number, cheek: number]
const profile: Section[] = [
  [-101, 43.5, 1, 73, 18, 73], [-97, 44.5, 3, 90, 19, 89], [-90, 48, 5, 101, 17, 97],
  [-82, 53, 6, 104, 13, 99], [-73, 57.5, 6, 101, 8, 100], [-65, 60, 6, 100, 4, 101],
  [-55, 62, 5, 104, 1, 101.5], [-42, 65, 4, 105, 0, 101.5], [-31, 67, 3, 102, 0, 101],
  [-16, 70, 2, 100, 0, 100], [0, 73, 1, 99, 0, 99], [15, 72, 0, 96, 0, 96],
  [26, 70, 0, 98, 0, 98], [38, 70, 0, 104, 0, 104], [53, 72, 1, 105, 0, 105],
  [75, 73, 2, 103, 0, 103], [96, 69, 3, 94, 0, 94],
]

function section(y: number) {
  let i=0
  while (i<profile.length-2 && y>profile[i+1][0]) i++
  const a=profile[Math.max(0,i-1)], b=profile[i]
  const c=profile[i+1], d=profile[Math.min(profile.length-1,i+2)]
  const dy=c[0]-b[0], t=(y-b[0])/dy
  // Hermite tangents use the true distances between the closer lip and
  // chin sections and the more widely spaced sections on the forehead.
  const sample=(k:number)=>{
    const inSlope=(c[k]-a[k])/(c[0]-a[0])
    const outSlope=(d[k]-b[k])/(d[0]-b[0])
    return b[k]+(c[k]-b[k])*t*t*(3-2*t)+dy*t*(1-t)*((1-t)*inSlope-t*outSlope)
  }
  return {width:sample(1),side:sample(2),front:sample(3),rise:sample(4),cheek:sample(5)}
}

const falloff=(v:number)=>Math.exp(-v*v)
const lipCurve=(u:number)=>1.3*falloff((u-8)/6)-1.5*falloff((u-24)/5)
function relief(x:number,y:number) {
  const u=Math.abs(x)
  const mound=(cx:number,cy:number,w:number,h:number)=>falloff((u-cx)/w)*falloff((y-cy)/h)
  const brow=5*mound(28,34+.14*(u-30),25,8)
  const orbit=-5*mound(32,15,21,11)+2*mound(49,14,10,14)
  const cheek=7*mound(44,-5,23,17)-4*mound(49,-38,17,20)
  // Extend the dome up the bridge. Narrow it over the septum so the
  // two wings can rise independently on either side of the nostrils.
  const bridge=(11+6*falloff((y+16)/19))*mound(0,-1,10,33)
  const radius=9-3.2*falloff((y+30)/8)
  const base=1/(1+Math.exp(-(y+33.3)/2.45))
  const tip=15*mound(0,-27,radius,13.5)*(1+(u/radius)**2)*base
  const wing=11*mound(15.8,-26.5,5.4,6.6)-4*mound(10,-31.3+.29*(u-10),5.5,5)
  // Recess the base locally without pulling the upper lip back with it.
  const nose=bridge+tip+wing-1.8*mound(20,-29,3,7)-3*mound(0,-37.5,9,6.8)
  const philtrum=1.4*mound(5,-40,3,6)-mound(0,-40,3,5)
  const line=-53+lipCurve(u)
  const lips=3.4*mound(6,line+4.2,14,4)+4.7*mound(0,line-4.3,18,4.4)
    -1.85*mound(0,line,23,2.2)-1.55*mound(23,line,4.3,5.2)
  return brow+orbit+cheek+nose+philtrum+lips
}

function depth(row:ReturnType<typeof section>,x:number,y:number) {
  const q=(x/row.width)**2
  const arc=Math.sqrt(Math.max(0,1-q))
  // Keep the rolls of the lips and the hollow above the chin local to
  // the mouth. Outside it the cheek follows a single broad plane.
  const front=row.cheek+(row.front-row.cheek)*falloff((x/26)**2)
  return row.side+((front-row.side)*(1+.24*q)+relief(x,y))*arc
}

// Carry the cheekbones out towards the ears, without scaling the orbits,
// nose or mouth. Fade into the narrower jaw and the temples under the band.
function arch(y:number) {
  return 5*falloff((y+7)/43)
}

const skin=paint(0xe7a27c,'skin')
const hair=paint(0x1c1821,'hair')
const mm=(x:number,y:number,z:number):Point=>[x/1000,y/1000,z/1000]

// Heights in mm and columns from the midline. Each edge lands on a
// shared row or column of the full and reduced skull grids.
const socket={bottom:4,top:33,inner:4,outer:14}
function eye(b:Carving,side:number,orbit:number[][]) {
  const spans=20, curvature=1/34
  const stations=Array.from({length:spans+1},(_,i)=>{
    const t=side*(i*2/spans-1)
    const x=32+15.5*t, y=15+.105*(x-32)
    const open=Math.abs(t)===1 ? 0 : .045+1.14*Math.pow(1-t*t,.84)
    const top=y+open*(3.7-.85*t), bottom=y-open*(3.45+.83*t)
    // The outer corner sits much farther back on the cheek than the inner
    // corner at the bridge. Bend the cap down to the socket at both ends.
    const crown=96-.2*(x-32)
    const recess=crown-depth(section(y),x,y)+.7*(1-t**8)
    const z=(h:number)=>crown-recess*t*t-(h-15)**2*curvature
    // A single vertex at each canthus keeps the opening watertight
    // without folding a sliver of skin flat on every blink.
    const tip=open ? undefined : b.vertex(mm(side*x,y,z(y)),paint(0x753e36,'eye'))
    return {x,top,bottom,z,t,tip}
  })
  const rim=paint(0x552d2c,'skin')
  b.bands([0,.24,.5,.76,1].map((v,i)=>({
    color:paint([0x9b7062,0xe4cdc0,0xe2cfc4,0xad9182,0x583737][i],'eye'),
    points:stations.map(({x,top,bottom,z,tip})=>{
      const h=bottom+v*(top-bottom)
      return tip ?? mm(side*x,h,z(h))
    }),
  })),false)

  const lid=(upper:boolean,closed=false)=>{
    // Keep the lash line on the cornea. Ease the roll and crease into
    // the socket at the corners, where there is very little soft tissue.
    const rows=upper ? [
      [0,0,paint(0x2e1d21,'skin')],[.72,.96,rim],[2,1.34,paint(0xd59275,'skin')],
      [4,.82,paint(0xb66e57,'skin')],[5.6,.29,paint(0x975342,'skin')],[8.8,0,skin],
    ] : [
      [0,0,rim],[.72,.63,paint(0xd68a72,'skin')],[1.75,.84,paint(0xd59275,'skin')],
      [2.9,.55,skin],[4.05,.25,skin],[5.3,0,skin],
    ]
    return rows.map(([rise,lift,color])=>({
      color,
      points:stations.map(({x,top,bottom,z,t})=>{
        const h=upper?top:bottom
        if(!rise){
          const edge=closed?bottom:h
          return mm(side*x,edge,z(edge))
        }
        const corner=t**4
        const v=h+(upper?1:-1)*rise*(1-.2*corner)
        const orbital=depth(section(v),x,v)
        const u=rise/(upper?9.5:7.8)
        const blend=u*u*(3-2*u)
        const openZ=orbital+((z(h)-orbital)*(1-blend)+lift)*(1-corner)
        if(!closed || corner===1)return mm(side*x,v,openZ)
        // Sweep the lash line over the globe while the fold stays
        // anchored in the socket. Do not stretch or squash the iris.
        const weight=1-Math.min(1,(rise/8)**2)
        const cy=v-(top-bottom)*weight
        const cz=z(cy)+.45+.62*lift
        const contact=(1-.4*corner)*Math.min(1,Math.max(0,(8-rise)/3))
        return mm(side*x,cy,openZ+contact*(cz-openZ))
      }),
    }))
  }
  // Direct both diagonals from the corner into the fold so the closing
  // lid stays in front of the cornea on either side of the pupil.
  const axis=side*.032
  const upper=b.bands(lid(true),false,'fixed',axis)
  const [margin,...folds]=lid(false)
  const lower=b.bands([...folds.reverse(),{
    color:margin.color,
    points:margin.points.map((p,i)=>i===0 || i===spans ? upper[0][i] : p),
  }],false,'fixed',axis)
  const border=[...lower,...upper.slice(1)]
  b.stitch(upper.at(-1)!,orbit.at(-1)!)
  b.stitch(lower[0].slice().reverse(),orbit[0].slice().reverse())
  b.stitch(border.map(row=>row[0]),orbit.map(row=>row[0]))
  b.stitch(border.map(row=>row[spans]).reverse(),orbit.map(row=>row.at(-1)!).reverse())

  const target=Float32Array.from(lid(true,true).flatMap(row=>row.points.flat()))
  // The lash line follows the same parabola as the cornea. The chord
  // between the two poses falls short by curvature * height² * t * (1-t).
  const arc=stations.map(({top,bottom})=>curvature*(top-bottom)**2/1000)
  return {start:upper[0][0]*3,arc,target}
}

// The rim flares away from the head at the back, folds into the scapha,
// then turns back out over the antihelix. Both ends sink into the skull.
function ear(b:Carving,side:number) {
  const folds=[
    [.45,-6,0xad644c],[.86,-4,0xbe795a],[1,4,0xcf8464],
    [.95,8.5,0xe39872],[.82,9,0xe59c78],[.72,4,0xac5d47],
    [.56,7,0xd88967],[.37,4,0xb5624c],[.2,-4,0x884135],
  ]
  b.bands(folds.map(([r,lift,dye])=>({
    color:paint(dye,'skin'),
    points:Array.from({length:20},(_,i)=>{
      const a=i*Math.PI/10, back=Math.sin(a), up=Math.cos(a)
      // Offset the bowl towards the jaw joint. Let the helix disappear
      // into the fleshy lobe instead of tracing a second concentric oval.
      const y=-10+r*(6+31*up)
      const z=10-r*(6+16*back*(1+.24*up)+5*up)
      const lobe=falloff((up+1)/.38)*falloff((r-.68)/.23)
      const tragus=falloff((z-17)/3)*falloff((y+8)/6)
      const x=section(y).width+arch(y)+lift+3.5*r*back+3*lobe+2.5*tragus
      return mm(side*x,y,z)
    }),
  })),true,'adaptive')
}

// Sweep over the ear before dropping to the nape. The innermost band
// tucks into the skin, hiding the cut edge even in profile.
function hairline(b:Carving) {
  const rows=[[-16,0],[0,0],[2,.08],[3,.34],[2,.68],[0,1]]
  b.bands(rows.map(([lift,t])=>({
    color:hair,
    points:Array.from({length:48},(_,i)=>{
      const a=(i-24)*Math.PI/24, s=Math.sin(a), c=Math.cos(a)
      const temple=1/(1+Math.exp(16*(c-.6)))
      const nape=1/(1+Math.exp(22*(c+.26)))
      const edge=76-34*temple-135*nape-3*Math.cos(a*11)+2*Math.sin(a*5)
      const y=edge+(94-edge)*t
      return mm((80+lift)*s,y,(110+lift)*c)
    }),
  })))
}

// Elliptical sections keep the thickness of the locks visible in profile.
function locks(b:Carving,side:number) {
  const strand=(rows:number[][],color:number)=>{
    b.wrap(rows.map(([x,y,z,w,d])=>Array.from({length:6},(_,i)=>{
      const a=i*Math.PI/3
      return mm(side*(x+w*Math.sin(a)),y,z+d*Math.cos(a))
    })),color)
  }
  for(let i=0;i<5;i++){
    const a=.29+.31*i, x=Math.cos(a), z=Math.sin(a)
    strand([[63*x,65,-49*z,15,25],[72*x,0,-88*z,18,24],
      [73*x,-70,-94*z,17,21],[70*x+15,-143,-100*z,13,17],
      [86*x+18,-193-17*i,-132*z-27,1,1]],i%2?hair:paint(0x241f28,'hair'))
  }
  // Narrow sideburns follow the temple down in front of the ear.
  strand([[47,84,80,9,11],[65,54,59,10,13],[73,34,40,8,12],
    [76,8,31,6,10],[74,-13,28,4,6],[70,-31+side*4,31,.4,.4]],hair)
  b.ornament(()=>{
    for(let i=0;i<5;i++) {
      const x=side>0?41+i*4:45+i*3
      strand([[x-18,84,95,4,5],[x,65,92-4*i,3,4],[64+i*2,39,65-4*i,2,2],
        [70+i*2,16,52-4*i,1,1],[70+i,-4-6*i,47-i*4,.25,.25]],paint(0x29232a,'hair'))
    }
    // A few wisps sweep across the forehead from the part.
    for(let i=0;i<4;i++){
      const x=side>0?32+i*3:12+i*4
      strand([[x-12,82,106-i,2.5,3],[x,66,107-1.6*i,1.8,2],
        [x+9,54,104-2*i,1,1],[x+15,44-i*2,98-2*i,.22,.22]],hair)
    }
  })
}

// One closed cross-section per height. Concentrate vertices at the lips
// and nose, using the last twelve spans for the curve behind the ears.
function skull(b:Carving) {
  const heights=[-101,-99,-96,-91,-86,-81,-76,-71,-65,-62,-58.5,-57,-55,-54,-53,-52,-51,-49.5,
    -48,-45,-41,-38,-34,-32.5,-31.3,-29.5,-27.5,-25.5,-23,-20,-17,-13,-7,-1,4,9,13,18,23,28,33,39,47,59,75,96]
  const arcs=Array.from({length:49},(_,i)=>{
    const t=(i-24)*Math.PI/24
    return Math.sin(.5*t-.14*Math.sin(t))
  })
  const levels=[-123,-108,...heights]
  const rings=levels.map(y=>{
    const neck=y<-101
    const row=neck?{width:43,side:-6,front:y===-123?36:43,rise:y===-123?0:12,cheek:0}:section(y)
    // Lift the flanks of each ring toward the jaw hinge, then ease
    // back into the neck without moving the centre of the chin.
    const rise=row.rise
    const spread=neck?0:arch(y)
    // Concentrate the shared columns on the nostril and the outer roll
    // of each wing. Keep the coarse samples on both sides of the hollow.
    const focus=.24*falloff((y+28)/14)
    const points=arcs.map((arc,i)=>{
      const column=Math.abs(i-24)
      if(y>socket.bottom && y<socket.top && column>socket.inner && column<socket.outer)return null
      const x=row.width*arc*(1-focus*falloff((arc/.54)**4))
      const t=Math.max(0,3*Math.abs(arc)-2)
      const lateral=x+Math.sign(x)*spread*t*t*(3-2*t)
      // Place an entire row along the lip seam, including the coarser
      // mesh, and let the adjacent rings follow the bow without bunching.
      const h=y+lipCurve(Math.abs(x))*falloff((y+53)/8)
      return mm(lateral,h+rise*arc*arc,neck?row.side+(row.front-row.side)*Math.sqrt(1-arc*arc):depth(row,x,h))
    })
    const back=neck?48:103-53*falloff((y+101)/32)
    for(let i=1;i<12;i++){
      const a=i*Math.PI/12
      points.push(mm((row.width+spread)*Math.cos(a),y+rise,row.side-back*Math.sin(a)))
    }
    return {color:neck?paint(0xb77056,'skin'):skin,points}
  })
  const grid=b.bands(rings,true,'adaptive',0)
  const rows=grid.slice(levels.indexOf(socket.bottom),levels.indexOf(socket.top)+1)
  return (side:number)=>rows.map(row=>side>0
    ? row.slice(24+socket.inner,24+socket.outer+1)
    : row.slice(24-socket.outer,24-socket.inner+1))
}

export function sculptFace(b:Carving) {
  const orbit=skull(b)
  hairline(b)
  const lids=[-1,1].map(side=>eye(b,side,orbit(side)))
  for(const side of [-1,1]){
    ear(b,side)
    locks(b,side)
  }
  return (geometry:BufferGeometry)=>{
    const position=geometry.getAttribute('position') as BufferAttribute
    const normal=geometry.getAttribute('normal') as BufferAttribute
    // Bake the closed pose once, including the skin across each shared
    // edge. An isolated lid would change the lighting at the fixed corners.
    const closed=new BufferGeometry()
    const pose=position.clone()
    for(const {start,target} of lids)pose.array.set(target,start)
    closed.setAttribute('position',pose)
    closed.setIndex(new BufferAttribute(geometry.index!.array.subarray(geometry.drawRange.start),1))
    closed.computeVertexNormals()
    const parts=lids.map(({start,arc,target})=>{
      const end=start+target.length
      const direction=closed.attributes.normal.array.slice(start,end)
      const origin=position.array.slice(start,end), rest=normal.array.slice(start,end)
      return {start,arc,origin,rest,target,direction}
    })
    let last=0
    return (time:number)=>{
      const cycle=time%16
      const dt=cycle-(cycle<5?2.8:cycle<10?7.2:13.3)
      const t=Math.max(0,Math.min(1,dt<.12?dt/.083:1-(dt-.12)/.14))
      const amount=t*t*(3-2*t)
      if(last===amount)return
      last=amount
      for(const {start,arc,origin,rest,target,direction} of parts){
        for(let i=0;i<origin.length;i++){
          position.array[start+i]=origin[i]+(target[i]-origin[i])*amount
          normal.array[start+i]=Math.round(rest[i]+(direction[i]*32767-rest[i])*amount)
        }
        for(let i=0;i<arc.length;i++)position.array[start+3*i+2]+=arc[i]*amount*(1-amount)
        position.addUpdateRange(start,origin.length)
        normal.addUpdateRange(start,origin.length)
      }
      position.needsUpdate=normal.needsUpdate=true
    }
  }
}
