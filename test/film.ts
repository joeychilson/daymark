// Film real browser frames against a disposable journal. Requires Chrome and ffmpeg.
import { chromium, type Page } from "playwright-core"
import { mkdirSync } from "node:fs"
import { preview } from "./dev"
import { localDay } from "../src/habits"

const { origin, store, server } = preview({signIn:true})
// Stage the last few goals with disposable entries.
const {activities} = store.snapshot(), today = localDay()
for (const [icon, value] of [["drop",7],["book-open-text",10]] as const) {
  const a = activities.find(a => a.icon === icon)!
  store.change(crypto.randomUUID(), {type:"log",id:a.id,day:today,value}, today)
}
const browser = await chromium.launch({channel:"chrome"})
const desktop = await browser.newPage({viewport:{width:1320,height:900}})
const phone = await browser.newPage({viewport:{width:414,height:900}, hasTouch:true, isMobile:true, colorScheme:"dark"})
const stage = await browser.newPage({viewport:{width:1920,height:1080}})
const out = "video/" + Date.now()
mkdirSync(out, {recursive:true})
console.log("Recording to", out)
const encoder = Bun.spawn(["ffmpeg","-loglevel","error","-filter_threads","1","-threads","2","-framerate","60","-f","image2pipe","-vcodec","mjpeg","-i","-",
  "-c:v","libx264","-threads","3","-preset","veryfast","-crf","16","-pix_fmt","yuv420p","-movflags","+faststart",out + "/Daymark.mp4"],
  {stdin:"pipe",stderr:"inherit"})
const asset = async (name:string) => (await Bun.file("dist/"+name).bytes()).toBase64()
await stage.setContent(`<style>
@font-face{font-family:DM;src:url(data:font/woff2;base64,${await asset("dm.woff2")})}
*{box-sizing:border-box}body{margin:0;background:#222224;color:#ede9de;font:670 32px DM;letter-spacing:-.8px}
main{display:flex;justify-content:center;gap:42px;margin-top:42px}
img{background:#222224;box-shadow:0 0 0 1px #ffffff32,0 6px 20px #0004;border-radius:20px}
#phone{border-radius:36px}p{margin:46px 0;text-align:center}
b{display:block;position:fixed;width:48px;height:48px;border-radius:50%;background:#ec5e2c55;box-shadow:0 0 0 3px #fff,0 0 0 6px #eb5e2c;opacity:0}
</style><main><img width="1320" height="900" id="desktop"><img width="414" height="900" id="phone"></main><b></b><p></p>`)

function index(page:Page) { return page === desktop ? "desktop" : "phone" }
async function capture(page:Page, time = 0) {
  await page.evaluate(ms => {
    for (const anim of document.getAnimations()) {
      if (ms >= Number(anim.effect?.getComputedTiming().endTime)) anim.finish()
      else {
        anim.pause()
        anim.currentTime = ms
      }
    }
  },time)
  const image = await page.screenshot({ caret:"initial", timeout:45000, type:"jpeg", quality:98 })
  await stage.evaluate(async ({id,src}) => {
    const img = document.getElementById(id) as HTMLImageElement
    img.src = "data:image/jpeg;base64," + src
    await img.decode()
  },{id:index(page),src:image.toString("base64")})
}

let counter = 0
async function frame(caption: string, repeat = 1, touch?: {x:number,y:number,alpha:number,r:number}) {
  await stage.evaluate(async ({caption,touch}) => {
    document.querySelector("p")!.textContent = caption
    const dot = document.querySelector("b")!
    dot.style.opacity = String(touch?.alpha ?? 0)
    if (touch) dot.style.transform = `translate(${touch.x-24}px,${touch.y-24}px) scale(${touch.r})`
    dot.style.left = dot.style.top = "0px"
    await document.fonts.ready
  },{caption,touch})
  const image = await stage.screenshot({caret:"initial",timeout:45000,type:"jpeg",quality:98})
  for(let i=0;i<repeat;i++) encoder.stdin.write(image)
  await encoder.stdin.flush()
  counter += repeat
}
async function tap(page: Page, selector: string, caption: string, frames: number, sync = false) {
  const button = page.locator(selector).first()
  const peer = page === phone ? desktop : phone
  const before = sync && await peer.locator("main").innerHTML()
  const box = (await button.boundingBox())!
  const panel = (await stage.locator("#"+index(page)).boundingBox())!
  const point = { x:panel.x + box.x + box.width / 2, y:panel.y + box.y + box.height / 2 }
  console.log(counter,index(page),caption)
  for (let i=0; i<7; i++) await frame(caption,1,{...point,alpha:(i+1)/7,r:1.05-i*.04})
  if (page === phone) await button.tap()
  else await button.click()
  if (before) {
    await peer.waitForFunction(old => document.querySelector("main")!.innerHTML !== old,before)
    await capture(peer,400)
  }
  // Sample presses at 60 fps, then reuse unchanged frames between sprite cels.
  const duration = await page.evaluate(() => Math.max(0,...document.getAnimations().map(a => Number(a.effect?.getComputedTiming().endTime))))
  const last = Math.ceil(duration * 60/1000)
  const samples = Array.from({length:Math.min(frames,Math.max(13,Math.min(last+1,20)))},(_,i)=>i)
  if (last > 20) for(let i=3;i<=16;i++){
    const time = Math.ceil(i*115*60/1000)
    if (time < frames) samples.push(time)
  }
  for(const [i,time] of samples.entries()){
    if(time <= last) await capture(page, 1000*time/60)
    await frame(caption,(samples[i+1] ?? frames)-time,{...point,alpha:Math.max(0,1-time/12),r:.78+time*.045})
  }
}
try {
  for(const page of [desktop,phone]){
    const cdp = await page.context().newCDPSession(page)
    await cdp.send("Animation.enable")
    await cdp.send("Animation.setPlaybackRate",{playbackRate:0})
    await page.goto(origin.href)
    await page.locator(".log").waitFor()
    await page.evaluate(()=>document.fonts.ready)
    await capture(page,500)
  }
  await frame("One tap adds ten minutes",14)
  await tap(desktop,'.green .plus',"One tap adds ten minutes",70,true)
  await tap(phone,'.cyan .plus',"Phone and desktop stay in sync",77,true)
  await tap(desktop,'.pink .check',"Check off journaling",72,true)
  await tap(desktop,'.purple .plus',"Finish the day and see what blooms",103,true)
  await tap(phone,'.purple .minus',"Undo a tap",32,true)
  await tap(phone,'.purple .plus',"Put it back",68,true)
  await tap(desktop,'.pot',"A garden of your days",109)
  await tap(desktop,'dialog [aria-current=date]',"A garden of your days",24)
  await tap(phone,'[data-tab=history]',"Revisit the week",31)
  await tap(desktop,'[data-tab=history]',"Revisit the week",56)
  await tap(phone,'.grid-row.green .cell:nth-last-child(2)',"Correct yesterday’s walk",58)
  await tap(phone,'[data-act=adjust][data-by="-10"]',"Correct yesterday’s walk",34)
  await tap(phone,'[type=submit]',"Both histories update",65,true)
  await tap(desktop,'[data-tab=trends]',"Explore the last 30 days",73)
  await tap(phone,'[data-tab=trends]',"Explore the last 30 days",36)
  await tap(phone,'.trend-row.green',"Minutes walked by day",66)
  await tap(phone,'[data-tab=today]',"Daymark   ·   localhost:3210",20)
  await tap(desktop,'[data-tab=today]',"Daymark   ·   localhost:3210",20)
  await tap(desktop,'.cat',"Daymark   ·   localhost:3210",116)
} finally {
  await encoder.stdin.end()
  await browser.close()
  server.stop(true)
  store.db.close()
}
if (await encoder.exited) throw Error("Video encoding failed")
const small = Bun.spawn(["ffmpeg","-loglevel","error","-threads","2","-filter_threads","1","-i",out+"/Daymark.mp4","-vf","scale=960:-2","-c:v","libx264",
  "-threads","3","-crf","21","-pix_fmt","yuv420p","-movflags","+faststart",out + "/Daymark-small.mp4"], {stderr:"inherit"})
if (await small.exited) throw Error("Preview encoding failed")
console.log(counter, "frames")
