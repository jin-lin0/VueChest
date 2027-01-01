import { breastplate, chestCrest } from './breastplate'
import { collar } from './collar'
import { faceGuard } from './faceGuard'
import { sculptFace } from './faceSculpt'
import { paint } from './finish'
import { gauntlet } from './gauntlet'
import { Carving, TAU, type Point, type Ring } from './geometry'
import { pauldron, shoulderCrest } from './pauldron'

const brass = paint(0xcf9650,'gold'), trim = paint(0xffda88,'gold'), cord = paint(0xa5201c,'cord')
const steel = 0x344257, obsidian = paint(0x121828,'leather'), bone = paint(0xd1c4aa,'ivory')

// Overlapping lamellae and bound edges follow the torso down to the obi.
export function cuirass(enemy: boolean) {
  const b = new Carving()
  const armor = enemy ? 0x423038 : steel
  const neck: Ring[] = enemy ? [[.65,.085,.09]] : [[.557,.063,.066,0,-.009],[.633,.051,.052,0,-.012]]
  b.loft([[-.13,.18,.13],[.05,.18,.129],[.31,.272,.156],[.445,.268,.132],[.51,.12,.1],...neck],obsidian,24)
  breastplate(b,enemy)
  chestCrest(b,enemy)
  for(const s of [-1,1]){
    b.rod([s*.133,.343,-.165],[s*.168,.51,0],.042,paint(0x5b3326,'leather'))
    b.rod([s*.168,.51,0],[s*.133,.343,.165],.042,paint(0x5b3326,'leather'))
    for(let i=0;i<4;i++){
      // Segmented skirt, slit on both sides for the knees.
      const a = (s<0?-1:1)*Math.PI/2
      const y=-.145-i*.079, w=.28+i*.025
      b.loft([[y,w,.195+i*.022],[y+.1,w-.013,.179+i*.022]],armor,12,a-.82,a+.82,.035)
      b.loft([[y,w+.004,.199+i*.022],[y+.012,w+.002,.198+i*.022]],i===3?brass:paint(0x997550,'gold'),12,a-.82,a+.82)
    }
  }
  b.loft([[-.135,.268,.17],[-.025,.225,.16],[.03,.228,.16]],0x161929,32)
  for(let i=0;i<4;i++) {
    const y=-.081+i*.019
    b.loft([[y,.25-i*.004,.17],[y+.014,.249-i*.004,.17]],i===2?brass:paint(0x64352c,'leather'),24)
  }
  b.box(0,-.046,.17,.118,.075,.015,brass)
  b.box(0,-.046,.18,.09,.046,.01,obsidian)
  b.rod([0,-.046,.18],[0,-.046,.196],.026,trim,.02,6)
  // Raised crescent medallion on the back plate.
  b.rod([0,.235,-.116],[0,.235,-.19],.122,brass,.12,28)
  b.rod([0,.235,-.19],[0,.235,-.197],.11,obsidian,.11,28)
  for(let i=0;i<25;i++){
    const t=i/25*4.8
    const at=(angle:number,r:number):Point=>[Math.sin(angle+1.1)*r,.235+Math.cos(angle+1.1)*r,-.1975]
    const outer=at(t,.097), next=at(t+.192,.097)
    const a=at(t,.097-.033*Math.sin(i*Math.PI/25)), end=at(t+.192,.097-.033*Math.sin((i+1)*Math.PI/25))
    if(!i) b.tri(outer,next,end,trim)
    else if(i===24) b.tri(outer,next,a,trim)
    else b.quad(outer,next,end,a,trim)
  }
  b.rod([0,.235,-.21],[0,.235,-.196],.023,trim,.024,4)
  collar(b,enemy)
  return b
}

// Radial sections shared by the woven shell, its lining and the bindings.
// Round off the crown and let the slope ease out towards the brim.
type HatSection = [radius: number, height: number]
const canopy: HatSection[] = [
  [.228,.070], [.198,.077], [.158,.094], [.118,.116],
  [.078,.138], [.051,.150], [.028,.155],
]
const liningDepth=.008

function hatHeight(r: number) {
  const i=canopy.findIndex(([radius])=>radius<=r)
  if(i===0)return canopy[0][1]
  if(i<0)return canopy[canopy.length-1][1]
  const [outer,y]=canopy[i-1], [inner,top]=canopy[i]
  return y+(top-y)*(outer-r)/(outer-inner)
}

function travellingHat(b: Carving) {
  const cane=paint(0x302b36,'cane')
  const ring=(y:number,r:number):Ring=>[y,r,r]
  const anchor=(x:number,z:number):Point=>[x,hatHeight(Math.hypot(x,z))-liningDepth/2,z]
  // The oval band reaches higher at the temples than at the forehead.
  // Bury the upper edge between the lining and the reeds all the way round.
  const band=(w:number,d:number,y?:number)=>({
    color:obsidian,
    points:Array.from({length:32},(_,i):Point=>{
      const a=i*TAU/32, x=w*Math.sin(a), z=d*Math.cos(a)
      return y===undefined ? anchor(x,z) : [x,y,z]
    }),
  })
  b.bands([band(.074,.102,.069),band(.084,.111,.064),band(.087,.114,.071),
    band(.086,.112,.102),band(.082,.106)])
  b.loft([[.073,.0875,.1145],[.078,.088,.115]],brass,32)

  // Use matching vertices on both seams of the rolled edge, even when
  // skipping every other sector in the reflection and low detail pass.
  const weave=(rows:HatSection[],color:number,detail:'adaptive'|'fixed'='adaptive')=>b.bands(rows.map(([r,y])=>({
    color,
    points:Array.from({length:64},(_,i):Point=>{
      const a=i*TAU/64
      return [r*Math.sin(a),y,r*Math.cos(a)]
    }),
  })),true,detail)
  const lining=canopy.slice(0,5).map(([r,y]):HatSection=>[r,y-liningDepth])
  weave(canopy,cane)
  weave(lining,paint(0x16121b,'cane'))
  weave([lining[0],[.232,.063],[.234,.066],[.232,.069],canopy[0]],brass)
  b.loft([ring(.149,.035),ring(.156,.034),ring(.159,.016),
    ring(.166,.011),ring(.170,0)],brass,24)
  b.ornament(()=>{
    for(let i=0;i<32;i++){
      const t=TAU*i/32, x=Math.sin(t), z=Math.cos(t)
      const color=i%4?paint(0x64616a,'cane'):brass
      // A raised strip with buried edges follows the curve without the
      // separate end caps of a chain of short rods.
      b.bands(canopy.map(([r,y],j)=>{
        const w=.001+(i%4?.002:.006)*r
        const at=(s:number,lift:number):Point=>[r*x+s*z,y+lift,r*z-s*x]
        return {color,points:[at(-w,-.0004),at(0,j ? .0018 : 0),at(w,-.0004)]}
      }),false)
    }
    // Only the bindings stand proud of the reeds. The finer courses are
    // filtered in the material as the brim turns edge-on.
    const binding=(r:number,color:number,under=false)=>{
      const at=(x:number,lift:number):HatSection=>[x,hatHeight(x)+(under ? -liningDepth-lift : lift)]
      weave([at(r+.002,-.0004),at(r,.002),at(r-.002,-.0004)],color,'fixed')
    }
    binding(.203,brass)
    binding(.126,paint(0xb47b42,'gold'))
    binding(.201,0x8e3627,true)
  })
  for(const s of [-1,1]){
    // The ties leave the lining beside the temples and tuck into the scarf.
    b.rod(anchor(s*.104,.022),[s*.052,-.18,.071],.003,cord)
    b.rod(anchor(s*.107,.024),[s*.055,-.18,.073],.0012,brass)
  }
}

export function helmet(enemy: boolean) {
  const b=new Carving()
  const lids=enemy?undefined:sculptFace(b)
  if(!enemy) {
    travellingHat(b)
  } else {
    b.loft([[-.129,.056,.078,0,.04],[-.06,.117,.125],[.09,.134,.14],[.165,.1,.116],[.19,0,0]],0x10131d,20)
    faceGuard(b)
    b.loft([[.068,.164,.174],[.12,.157,.153],[.215,.097,.105],[.235,.008,.008]],steel,24,0,TAU,.08)
    b.loft([[.063,.173,.18],[.08,.168,.182]],brass,20)
    for(let i=0;i<4;i++){
      const y=-.17+i*.06, r=.217-i*.017
      b.loft([[y,r,r],[y+.07,r-.02,r-.02]],0x413442,16,.99,TAU-.99,.08)
      b.loft([[y,r+.004,r+.004],[y+.011,r,r]],brass,16,.99,TAU-.99)
    }
    for(const s of [-1,1]){
      // Swept, ridged antlers with a gold socket and an ivory cutting edge.
      const horn: Ring[] = [
        [.104,.071,.068,s*.108,.046],[.163,.059,.061,s*.196,.057],
        [.222,.046,.048,s*.263,.065],[.294,.036,.037,s*.308,.071],
        [.372,.023,.024,s*.32,.093],[.436,.01,.012,s*.312,.118],
        [.477,0,0,s*.298,.14],
      ]
      b.loft(horn.slice(0,3),brass,10,0,TAU,.15)
      b.loft(horn.slice(2),bone,10,0,TAU,.15)
      for(let i=1;i<5;i++){
        const [y,w,d,x,z]=horn[i]
        b.loft([[y,w+.004,d+.004,x,z],[y+.009,w+.002,d+.002,x,z]],i===1?cord:trim,10)
      }
      b.rod([s*.262,.208,.064],[s*.384,.29,.029],.032,brass,0)
    }
    b.rod([0,.119,.185],[0,.365,.11],.049,trim,0,4)
  }
  return {shape:b,lids}
}

export function limb(part: 'thigh'|'boot'|'sleeve'|'glove', enemy: boolean, side: number) {
  const b = new Carving()
  const leg=part==='thigh'||part==='boot'
  const l=leg?.47:.337, w=leg?.1:.071
  const arm=enemy?0x48343b:steel
  // The upper sleeve ends inside the leather shoulder lining.
  const rows: Ring[]=[[-l-.04,0,0],[-l,w*.82,w*.83],[-l*.82,w,w],[-l*.36,w*1.14,w*1.17]]
  if (part!=='sleeve') rows.push([0,w,w],[.045,0,0])
  b.loft(rows,obsidian,part==='sleeve' ? 14 : 16,0,TAU,.09)
  if(part==='sleeve') {
    pauldron(b,enemy,side)
    shoulderCrest(b,enemy,side)
  } else if(part==='thigh'){
    for(let i=0;i<4;i++){
      const y=.09-i*.066, r=w*(1.42+i*.13)
      b.loft([[y-.09,r,r],[y-.04,r*.94,r*.94],[y,r*.68,r*.68],[y+.015,0,0]],i%2?arm:enemy?0x6a4641:0x26334d,16)
      b.loft([[y-.09,r+.004,r+.004],[y-.077,r+.004,r+.004]],i===3?trim:brass,16)
    }
  } else {
    for(let i=0;i<5;i++) {
      const y=-i*l*.169, r=w*(1.25-i*.069)
      b.loft([[y-.075,r*.87,r*.87],[y,r,r]],i===4?brass:arm,16,0,TAU,.09)
      b.loft([[y-.01,r+.004,r+.004],[y+.004,r+.004,r+.004]],i%2?brass:0x64758a,16)
    }
    if (leg) b.rod([0,0,.078],[0,0,.12],.083,brass,.046,6)
  }
  return b
}

export function shoe() {
  const b = new Carving()
  b.loft([[-.093,.081,.153,0,.055],[-.025,.086,.166,0,.063],[.019,.073,.119,0,.02],[.072,.073,.073]],obsidian)
  b.loft([[-.094,.082,.161,0,.058],[-.077,.085,.162,0,.058]],paint(0x77503b,'leather'))
  b.loft([[-.067,.083,.073,0,.147],[-.031,.089,.074,0,.146],[.007,.05,.034,0,.152]],steel)
  return b
}

export const bladeCurve = .153
export const guardOffset = .21
export const pommelOffset = .327
export const bladeLength = (enemy: boolean) => enemy ? 1.68 : 1.46

// A curved, lacquered saya. Its mouth is the local origin, and it follows the
// same centreline as the blade from the guard to the tip.
function scabbard(length: number, enemy: boolean) {
  const shell = new Carving()
  const lacquer = enemy ? 0x451c21 : 0x152338
  const depth = enemy ? .08 : .06
  function band(start:number, end:number, scale:number, colour:number) {
    const at = (z:number, i:number):Point => {
      const t = z / length
      const a = TAU * i / 10
      return [
        .031 * scale * Math.cos(a),
        bladeCurve*t*t + depth * (1-.39*t) * scale * Math.sin(a),
        z,
      ]
    }
    for(let i=0;i<10;i++){
      shell.quad(at(start,i),at(start,i+1),at(end,i+1),at(end,i),colour)
    }
  }
  for(let i=0;i<18;i++) band(length*i/18,length*(i+1)/18,1,lacquer)
  for(const z of [0,.045,.21,.39,length-.089,length-.04]) {
    band(z,z+.021,1.09,brass)
  }
  for(let i=0;i<9;i++) band(.234+i*.017,.246+i*.017,1.07,i%2?cord:paint(0x553132,'cord'))
  shell.rod([0,bladeCurve,length-.016],[0,bladeCurve+.005,length+.026],.045,brass,.023,10)
  return shell
}

export function katana(enemy: boolean) {
  const hilt=new Carving(), edge=new Carving()
  const l=bladeLength(enemy)
  hilt.rod([0,0,-.31],[0,0,.163],.023,0x261726)
  for(let i=0;i<12;i++){
    const z=-.306+i*.039
    hilt.rod([0,0,z],[0,0,z+.014],.026,i%3?paint(0x7c3b2d,'cord'):brass)
  }
  gauntlet(hilt,enemy,-1)
  hilt.rod([0,0,.142],[0,0,.163],.083,obsidian,.079,16)
  for(let i=0;i<8;i++){
    const a=i*TAU/8
    const at=(r:number,z:number):Point=>[r*Math.cos(a),r*Math.sin(a),z]
    hilt.rod(at(.079,.139),at(.079,.166),.022,brass,.017,6)
    hilt.ornament(()=>{
      hilt.rod(at(.079,.167),at(.079,.171),.011,enemy ? cord : steel,.008,4)
      hilt.rod(at(.036,.165),at(.075,.165),.006,trim,.004,5)
    })
  }
  hilt.rod([0,0,.164],[0,0,.221],.034,trim,.032)
  hilt.rod([0,0,-pommelOffset],[0,0,-.295],.033,brass)
  function point(i:number,y:number,x=0):Point {
    const t=i/18
    return [x,y*(1-.46*t)+bladeCurve*t*t,guardOffset+l*t]
  }
  const spine=enemy?0x964037:0x7391ac
  const bevel=paint(enemy?0xff6830:0xaefbff,'edge')
  const tip=point(18,0)
  const w=enemy?.067:.046
  for(const s of [-1,1]){
    for(let i=0;i<17;i++){
      hilt.quad(point(i,w),point(i,0,.015*s),point(i+1,0,.015*s),point(i+1,w),spine)
      edge.quad(point(i,0,.015*s),point(i,-w),point(i+1,-w),point(i+1,0,.015*s),bevel)
    }
    // Both faces converge on the same point that drives the sword trail.
    hilt.tri(point(17,w),point(17,0,.015*s),tip,spine)
    edge.tri(point(17,0,.015*s),point(17,-w),tip,bevel)
  }
  return { hilt,edge, sheath:scabbard(l,enemy), length:l }
}
