#!/usr/bin/env bash
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT"

OUT="${E2E_OUTPUT_DIR:-test-results}"
PORT="${E2E_PORT:-4184}"
BASE="http://127.0.0.1:$PORT"
SESSION="${E2E_SESSION:-undertone-e2e}"

mkdir -p "$OUT"
OUT="$(cd "$OUT" && pwd)"

echo "==> Install browser QA harness"
if [[ -n "${AGENT_BROWSER_BIN:-}" ]]; then
  agent-browser() { "$AGENT_BROWSER_BIN" "$@"; }
else
  # Keep the pinned QA tool task-local; never modify global applications.
  npm install --prefix "$OUT/harness" --prefer-offline --no-save agent-browser@0.33.0 >/dev/null
  export PATH="$OUT/harness/node_modules/.bin:$PATH"
fi

echo "==> Start Undertone preview"
python3 scripts/preview.py --port "$PORT" >"$OUT/preview.log" 2>&1 &
PREVIEW_PID=$!
cleanup() {
  # Cleanup deliberately tolerates a browser that already exited.
  # shellcheck disable=SC2310
  agent-browser --session "$SESSION" close >/dev/null 2>&1 || true
  kill "$PREVIEW_PID" >/dev/null 2>&1 || true
  wait "$PREVIEW_PID" >/dev/null 2>&1 || true
}
trap cleanup EXIT

node - "$BASE" <<'NODE'
const base=process.argv[2],deadline=Date.now()+15000;
(async()=>{
  while(Date.now()<deadline){
    try{
      const r=await fetch(base,{cache:'no-store'});
      if(r.ok) process.exit(0);
    }catch{}
    await new Promise(r=>setTimeout(r,200));
  }
  console.error('Preview server did not become ready:',base);
  process.exit(1);
})();
NODE

echo "==> Open stable Canvas path"
agent-browser --session "$SESSION" open "$BASE/?renderer=canvas"
agent-browser --session "$SESSION" wait 1200
agent-browser --session "$SESSION" eval '(() => {
  const {musicSource, score} = window.undertoneDebug.state;
  const chooser = document.getElementById("stageState");
  if (musicSource !== "generated" || score !== "velvet" || chooser.selectedOptions[0].textContent !== "Relaxed focus")
    throw Error("A fresh listener did not get the default on-device session");
  const quickMusic = document.getElementById("stageSoundtrack");
  const settingsMusic = document.getElementById("soundtrack");
  if (quickMusic.value !== "generated/velvet" ||
      Array.from(quickMusic.options, o => o.value).join(",") !== Array.from(settingsMusic.options, o => o.value).join(","))
    throw Error("The player and Settings need the same soundtrack choices");
  quickMusic.value = "generated/felt";
  quickMusic.dispatchEvent(new Event("change", {bubbles:true}));
  if (settingsMusic.value !== "generated/felt" || window.undertoneDebug.playing)
    throw Error("Quick music must update Settings without starting playback");
  for (const [intention, hz, beats] of [["wind-down", 6, true], ["drift", 3, true], ["ambient", 10, false], ["focus", 40, true], ["steady", 16, true], ["soft", 10, true]]) {
    chooser.value = intention;
    chooser.dispatchEvent(new Event("change", {bubbles:true}));
    const state = window.undertoneDebug.state;
    const options = Array.from(chooser.options, option => option.value);
    if (options.join(",") !== "focus,steady,soft,wind-down,drift,ambient" || chooser.value !== intention)
      throw Error("The native picker must contain each intention exactly once");
    if (state.hz !== hz || state.beats !== beats || state.score !== "felt" || window.undertoneDebug.playing)
      throw Error("Intention settings or idle playback changed unexpectedly for " + intention);
    if (!document.getElementById("heroNote").textContent.includes("."))
      throw Error("Missing short preset description for " + intention);
  }
  settingsMusic.value = "generated/velvet";
  settingsMusic.dispatchEvent(new Event("change", {bubbles:true}));
  if (quickMusic.value !== "generated/velvet") throw Error("Settings must update the stage soundtrack");
  return true;
})()'

audit_overflow() {
  local name="$1" width="$2" height="$3"
  echo "==> Responsive overflow audit: $name ($width x $height)"
  agent-browser --session "$SESSION" set viewport "$width" "$height" >/dev/null
  agent-browser --session "$SESSION" wait 600
  agent-browser --session "$SESSION" eval '(async()=>{
    const tol=2;
    const visible=(el)=>{
      const style=getComputedStyle(el);
      return style.display!=="none"&&style.visibility!=="hidden"&&el.getClientRects().length>0;
    };
    const name=(el)=>el.id?"#"+el.id:"."+String(el.className||"").trim().split(/\s+/).filter(Boolean).join(".");
    const dock=document.querySelector("#transportDock");
    const dr=dock.getBoundingClientRect();
    const issues=[];
    const documentWidth=Math.max(document.documentElement.scrollWidth,document.body?.scrollWidth||0);
    if(documentWidth>innerWidth+tol) issues.push({type:"document-width",documentWidth,innerWidth});
    if(dr.left<-tol||dr.right>innerWidth+tol) issues.push({type:"dock-viewport",left:dr.left,right:dr.right,innerWidth});
    if(dock.scrollWidth>dock.clientWidth+tol) issues.push({type:"dock-scroll-width",scrollWidth:dock.scrollWidth,clientWidth:dock.clientWidth});
    const candidates=[...dock.querySelectorAll("button,input[type=range],.dock-visual-picks,.playback,.transport-end,.volume-control")].filter(visible);
    for(const el of candidates){
      const r=el.getBoundingClientRect();
      if(r.left<dr.left-tol||r.right>dr.right+tol) issues.push({type:"dock-child",element:name(el),left:r.left,right:r.right,dockLeft:dr.left,dockRight:dr.right});
      if(r.left<-tol||r.right>innerWidth+tol) issues.push({type:"viewport-child",element:name(el),left:r.left,right:r.right,innerWidth});
    }
    const hero=document.querySelector("#stageCenter");
    if(visible(hero)&&getComputedStyle(hero).opacity!=="0"){
      const r=hero.getBoundingClientRect();
      if(r.right>dr.left-8&&r.left<dr.right+8&&r.bottom>dr.top-8&&r.top<dr.bottom+8)issues.push({type:"hero-dock-overlap",heroRight:r.right,heroBottom:r.bottom,dockTop:dr.top});
    }
    const pickerBounds=[];
    const sheet=document.getElementById("settingsSheet"),toggle=document.getElementById("settingsButton");
    const settled=()=>Promise.allSettled(sheet.getAnimations({subtree:true}).map(animation=>animation.finished));
    toggle.click();
    for(const trigger of [null,"soundQuickButton","sceneQuickButton","timerButton"]){
      if(trigger)document.getElementById(trigger).click();
      await settled();
      const picker=sheet.querySelector(".dock-picker:not([hidden])");
      const r=picker.getBoundingClientRect();
      pickerBounds.push({id:picker.id,left:r.left,right:r.right,top:r.top,bottom:r.bottom});
      if(picker.scrollWidth>picker.clientWidth+tol) issues.push({type:"picker-content-width",id:picker.id,scrollWidth:picker.scrollWidth,clientWidth:picker.clientWidth});
      if(r.left<-tol||r.right>innerWidth+tol||r.top<-tol||r.bottom>innerHeight+tol) issues.push({type:"picker-viewport",id:picker.id,left:r.left,right:r.right,top:r.top,bottom:r.bottom,innerWidth,innerHeight});
      const overlap=Math.min(r.bottom,dr.bottom)-Math.max(r.top,dr.top);
      if(overlap>tol) issues.push({type:"picker-dock-overlap",id:picker.id,overlap,dockTop:dr.top,pickerBottom:r.bottom});
      if(trigger)picker.querySelector(".settings-back").click();
    }
    toggle.click();
    await settled();
    const result={viewport:{width:innerWidth,height:innerHeight},dock:{left:dr.left,right:dr.right,top:dr.top,bottom:dr.bottom,clientWidth:dock.clientWidth,scrollWidth:dock.scrollWidth},pickerBounds,issues};
    if(issues.length) throw new Error("Responsive overflow: "+JSON.stringify(result));
    return JSON.stringify(result);
  })()' | tee "$OUT/overflow-$name.json"
}

for spec in \
  "phone-small:320:568" \
  "phone-small-landscape:568:320" \
  "phone-landscape:844:390" \
  "iphone:390:844" \
  "iphone-wide:430:932" \
  "ipad-portrait:834:1194" \
  "ipad-pro-portrait:1024:1366" \
  "ipad-landscape:1194:834" \
  "laptop-small:1101:700" \
  "laptop:1280:720" \
  "desktop-compact:1366:768" \
  "desktop:1440:900" \
  "desktop-wide:1728:900"; do
  IFS=: read -r name width height <<<"$spec"
  audit_overflow "$name" "$width" "$height"
done
agent-browser --session "$SESSION" set viewport 1280 720 >/dev/null
agent-browser --session "$SESSION" wait 600

run_a11y() {
  local name="$1"
  echo "==> Axe audit: $name"
  agent-browser --session "$SESSION" a11y --tags wcag2a,wcag2aa,wcag21a,wcag21aa,wcag22aa --json >"$OUT/a11y-$name.json"
  node - "$OUT/a11y-$name.json" "$name" <<'NODE'
const fs=require('node:fs');
const [file,name]=process.argv.slice(2);
const raw=JSON.parse(fs.readFileSync(file,'utf8'));
const data=raw?.data?.result ?? raw?.data ?? raw;
const violations=Array.isArray(data?.violations)?data.violations:[];
const incomplete=Array.isArray(data?.incomplete)?data.incomplete:[];
console.log(`${name}: ${violations.length} axe violation(s), ${incomplete.length} incomplete check(s)`);
if(violations.length){
  for(const v of violations) console.error(`[${v.impact||'unknown'}] ${v.id}: ${v.help||''} (${v.nodeCount ?? v.nodes?.length ?? 0} nodes)`);
  process.exit(1);
}
NODE
}

run_a11y "main"
agent-browser --session "$SESSION" click "#settingsButton"
agent-browser --session "$SESSION" wait 300
run_a11y "settings"
agent-browser --session "$SESSION" eval '(async()=>{
  const get=id=>document.getElementById(id);
  const sheet=get("settingsSheet");
  const rows=[...get("settingsPicker").querySelectorAll("button")].map(button=>button.id);
  if(rows.length!==4||!["soundQuickButton","sceneQuickButton","timerButton","dockControls"].every(id=>rows.includes(id)))
    throw Error("Unexpected top-level settings controls: "+rows);
  if(document.querySelector("#stageCenter button")||!get("transportDock").contains(get("playButton")))
    throw Error("Playback belongs in the dock");
  const bounds=sheet.getBoundingClientRect();
  const back=()=>document.dispatchEvent(new KeyboardEvent("keydown",{key:"Escape",bubbles:true}));
  const checkFocus=id=>{if(document.activeElement!==get(id))throw Error("Focus did not return to "+id);};
  for(const [row,page] of [["sceneQuickButton","scenePicker"],["timerButton","timerPicker"],["soundQuickButton","soundPicker"]]){
    get(row).click();
    const active=get(page),next=sheet.getBoundingClientRect();
    if(active.hidden||active.inert||!get("settingsPicker").inert||[...sheet.querySelectorAll(".dock-picker:not([inert])")].length!==1)
      throw Error("Inactive settings page accepted input on "+page);
    if(Math.abs(next.bottom-bounds.bottom)>1||Math.abs(next.left-bounds.left)>1||Math.abs(next.width-bounds.width)>1)throw Error("Settings moved on "+page);
    if(page==="scenePicker"){
      const views=[...document.querySelectorAll("button")].filter(b=>b.textContent.trim()==="New view");
      if(views.length!==1||!active.contains(views[0]))throw Error("New view must live in Scene settings");
      const previous=window.undertoneDebug.state.seed;
      views[0].click();
      if(previous===window.undertoneDebug.state.seed)throw Error("New view did not change the scene seed");
    }
    back();checkFocus(row);
  }
  back();checkFocus("settingsButton");
  get("settingsButton").click();
  await new Promise(resolve=>setTimeout(resolve,220));
  if(sheet.inert||get("settingsPicker").hidden)throw Error("Reopening during dismissal lost the settings page");
  return true;
})()' >/dev/null
agent-browser --session "$SESSION" click "#settingsButton"

for spec in "sound:#soundQuickButton" "scene:#sceneQuickButton" "timer:#timerButton"; do
  name="${spec%%:*}"
  selector="${spec#*:}"
  agent-browser --session "$SESSION" click "#settingsButton"
  agent-browser --session "$SESSION" click "$selector"
  agent-browser --session "$SESSION" wait 300
  run_a11y "$name-picker"
  agent-browser --session "$SESSION" click "#settingsButton"
done

# Scroll the inner settings page as a listener would before clicking a lower row.
click_picker_option() {
  local selector="$1"
  agent-browser --session "$SESSION" eval "(async () => {
    const option = document.querySelector('$selector');
    await Promise.allSettled(document.getElementById('settingsSheet').getAnimations({subtree:true}).map(a => a.finished));
    option.scrollIntoView({block:'center', behavior:'instant'});
    await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
  })()" >/dev/null
  agent-browser --session "$SESSION" click "$selector"
}
echo "==> Palette changes do not tint application chrome"
agent-browser --session "$SESSION" click "#settingsButton"
agent-browser --session "$SESSION" click "#sceneQuickButton"
click_picker_option '#scenePicker [data-theme="moss"]'
CHROME_BG="$(agent-browser --session "$SESSION" eval 'getComputedStyle(document.documentElement).getPropertyValue("--bg").trim()' | tail -1 | tr -d '"\r')"
CHROME_SURFACE="$(agent-browser --session "$SESSION" eval 'getComputedStyle(document.documentElement).getPropertyValue("--surface").trim()' | tail -1 | tr -d '"\r')"
THEME_COLOR="$(agent-browser --session "$SESSION" eval 'document.querySelector("meta[name=theme-color]").content' | tail -1 | tr -d '"\r')"
THEME_STATE="$(agent-browser --session "$SESSION" eval 'window.undertoneDebug.state.theme' | tail -1 | tr -d '"\r')"
if [[ "$THEME_STATE" != "moss" || "$CHROME_BG" != "#151516" || "$CHROME_SURFACE" != "#222224" || "$THEME_COLOR" != "#151516" ]]; then
  echo "Palette leaked into UI chrome: theme=$THEME_STATE bg=$CHROME_BG surface=$CHROME_SURFACE meta=$THEME_COLOR"
  exit 1
fi
click_picker_option '#scenePicker [data-theme="mono"]'
agent-browser --session "$SESSION" click "#settingsButton"

echo "==> Quick-control behavior"
agent-browser --session "$SESSION" click "#settingsButton"
agent-browser --session "$SESSION" click "#soundQuickButton"
agent-browser --session "$SESSION" select '#soundPicker #soundtrack' 'generated/felt'
click_picker_option '#soundPicker [data-preset="focus"]'
MODE="$(agent-browser --session "$SESSION" eval 'window.undertoneDebug.state.preset' | tail -1 | tr -d '"\r')"
if [[ "$MODE" != "focus" ]]; then echo "Sound picker did not change mode"; exit 1; fi
agent-browser --session "$SESSION" eval '(() => {
  const {musicSource,score}=window.undertoneDebug.state;
  if(musicSource!=="generated"||score!=="felt") throw Error("Mode change lost the selected soundtrack");
  return true;
})()' >/dev/null
click_picker_option '#soundPicker [data-preset="soft"]'
click_picker_option '#soundPicker [data-route="speakers"]'
ROUTE="$(agent-browser --session "$SESSION" eval 'window.undertoneDebug.state.route' | tail -1 | tr -d '"\r')"
if [[ "$ROUTE" != "speakers" ]]; then echo "Sound picker did not switch route"; exit 1; fi
click_picker_option '#soundPicker [data-route="headphones"]'
agent-browser --session "$SESSION" click "#settingsButton"

agent-browser --session "$SESSION" click "#settingsButton"
agent-browser --session "$SESSION" click "#timerButton"
agent-browser --session "$SESSION" fill '#customTimerMinutes' '17'
agent-browser --session "$SESSION" press Tab
CUSTOM_TIMER="$(agent-browser --session "$SESSION" eval 'window.undertoneDebug.state.timer' | tail -1 | tr -d '"\r')"
if [[ "$CUSTOM_TIMER" != "17" ]]; then echo "Custom duration did not update the timer"; exit 1; fi
agent-browser --session "$SESSION" click '[data-timer="15"]'
TIMER_SETTING="$(agent-browser --session "$SESSION" eval 'window.undertoneDebug.state.timer' | tail -1 | tr -d '"\r')"
if [[ "$TIMER_SETTING" != "15" ]]; then echo "Timer picker did not update timer"; exit 1; fi
agent-browser --session "$SESSION" click "#settingsButton"

agent-browser --session "$SESSION" click "#settingsButton"
agent-browser --session "$SESSION" click "#dockControls"
agent-browser --session "$SESSION" wait 500
run_a11y "tune"

echo "==> Keyboard tabs and rapid selection keep the current pane consistent"
agent-browser --session "$SESSION" focus '#tab-tune'
agent-browser --session "$SESSION" press ArrowRight
agent-browser --session "$SESSION" eval '(()=>{if(document.activeElement.id!=="tab-sessions"||document.querySelector("#pane-sessions").hidden)throw Error("Keyboard tab navigation failed");return true})()' >/dev/null
agent-browser --session "$SESSION" eval 'document.querySelector("#tab-about").click();document.querySelector("#tab-sessions").click();true' >/dev/null
agent-browser --session "$SESSION" wait 400
agent-browser --session "$SESSION" eval '(()=>{if(document.querySelector("#pane-sessions").hidden||!document.querySelector("#pane-about").hidden||document.querySelector("#tab-sessions").getAttribute("aria-selected")!=="true")throw Error("Stale tab transition won");return true})()' >/dev/null
run_a11y "sessions"
agent-browser --session "$SESSION" click '#tab-about'
agent-browser --session "$SESSION" wait 400
run_a11y "about"
agent-browser --session "$SESSION" click "#closePanel"
agent-browser --session "$SESSION" wait 400

echo "==> Timer + breathing interaction regression"
agent-browser --session "$SESSION" eval 'window.undertoneDebug.change({musicSource:"generated",route:"headphones",preset:"soft",breathing:true,timer:0}); true' >/dev/null
agent-browser --session "$SESSION" click "#playButton"
agent-browser --session "$SESSION" wait 900

PLAYING="$(agent-browser --session "$SESSION" eval 'window.undertoneDebug.playing' | tail -1 | tr -d '"\r')"
BREATHING="$(agent-browser --session "$SESSION" eval 'window.undertoneDebug.breathingActive' | tail -1 | tr -d '"\r')"
if [[ "$PLAYING" != "true" || "$BREATHING" != "true" ]]; then
  echo "Playback or breathing guide did not start: playing=$PLAYING breathing=$BREATHING"
  exit 1
fi

audit_mouse_idle() {
  agent-browser --session "$SESSION" wait 7200
  agent-browser --session "$SESSION" eval '(() => {
    const visible = selector => {
      const style = getComputedStyle(document.querySelector(selector));
      return style.display !== "none" && style.visibility !== "hidden" && Number(style.opacity) > 0;
    };
    if (!document.body.classList.contains("idle") ||
        ["#transportDock", ".stage-top", "#stageCenter", "#transportPeek"].some(visible))
      throw Error("Mouse-idle controls remained visible");
    return true;
  })()' >/dev/null
  agent-browser --session "$SESSION" mouse move 41 120
  agent-browser --session "$SESSION" wait 300
  agent-browser --session "$SESSION" eval '(() => {
    if (document.body.classList.contains("idle") ||
        getComputedStyle(document.querySelector("#transportDock")).visibility !== "visible" ||
        !window.undertoneDebug.playing) throw Error("Mouse movement failed to reveal the dock");
    return true;
  })()' >/dev/null
}

echo "==> A stationary mouse leaves only the scene until it moves"
audit_mouse_idle

echo "==> Revealing tucked controls preserves playback and keyboard focus"
agent-browser --session "$SESSION" eval 'document.querySelector("#visual").dispatchEvent(new PointerEvent("pointerdown", {bubbles: true, pointerType: "touch"}))' >/dev/null
agent-browser --session "$SESSION" wait 6000
agent-browser --session "$SESSION" eval '(() => {
  const pill = document.querySelector("#transportPeek");
  if (pill.hidden) throw Error("Touch controls did not tuck");
  pill.dispatchEvent(new PointerEvent("pointerenter", {pointerType: "touch"}));
  if (pill.hidden) throw Error("Touch lost its target before the click");
  return true;
})()' >/dev/null
agent-browser --session "$SESSION" focus '#transportPeek'
agent-browser --session "$SESSION" press Enter
agent-browser --session "$SESSION" eval '(() => {
  if (document.body.classList.contains("transport-tucked") ||
      !window.undertoneDebug.playing || document.activeElement.id !== "playButton")
    throw Error("Revealing playback controls lost playback or focus");
  return true;
})()' >/dev/null

agent-browser --session "$SESSION" eval 'window.undertoneDebug.setTimer(0.1); true' >/dev/null
TIMER_START="$(agent-browser --session "$SESSION" eval 'window.undertoneDebug.timerRemaining' | tail -1 | tr -d '"\r')"
BREATH_START="$(agent-browser --session "$SESSION" eval 'parseFloat(document.querySelector("#breathRing").style.getPropertyValue("--breath"))' | tail -1 | tr -d '"\r')"
agent-browser --session "$SESSION" screenshot "$OUT/breathing-start.png" >/dev/null
agent-browser --session "$SESSION" wait 1200
TIMER_MID="$(agent-browser --session "$SESSION" eval 'window.undertoneDebug.timerRemaining' | tail -1 | tr -d '"\r')"
BREATH_MID="$(agent-browser --session "$SESSION" eval 'parseFloat(document.querySelector("#breathRing").style.getPropertyValue("--breath"))' | tail -1 | tr -d '"\r')"
agent-browser --session "$SESSION" screenshot "$OUT/breathing-mid.png" >/dev/null

awk -v a="$TIMER_START" -v b="$TIMER_MID" 'BEGIN { exit !(b < a - 0.7) }' || {
  echo "Timer did not count down while playing: start=$TIMER_START mid=$TIMER_MID"
  exit 1
}
awk -v a="$BREATH_START" -v b="$BREATH_MID" 'BEGIN { d=a-b; if(d<0)d=-d; exit !(d > 0.015) }' || {
  echo "Breathing ring did not visibly animate: start=$BREATH_START mid=$BREATH_MID"
  exit 1
}

agent-browser --session "$SESSION" click "#playButton"
agent-browser --session "$SESSION" wait 650
PAUSED_PLAYING="$(agent-browser --session "$SESSION" eval 'window.undertoneDebug.playing' | tail -1 | tr -d '"\r')"
PAUSED_1="$(agent-browser --session "$SESSION" eval 'window.undertoneDebug.timerRemaining' | tail -1 | tr -d '"\r')"
agent-browser --session "$SESSION" wait 1000
PAUSED_2="$(agent-browser --session "$SESSION" eval 'window.undertoneDebug.timerRemaining' | tail -1 | tr -d '"\r')"
if [[ "$PAUSED_PLAYING" != "false" ]]; then
  echo "Playback did not pause"
  exit 1
fi
awk -v a="$PAUSED_1" -v b="$PAUSED_2" 'BEGIN { d=a-b; if(d<0)d=-d; exit !(d < 0.25) }' || {
  echo "Timer changed while paused: first=$PAUSED_1 second=$PAUSED_2"
  exit 1
}

agent-browser --session "$SESSION" click "#playButton"
agent-browser --session "$SESSION" wait 650
RESUME_1="$(agent-browser --session "$SESSION" eval 'window.undertoneDebug.timerRemaining' | tail -1 | tr -d '"\r')"
agent-browser --session "$SESSION" wait 700
RESUME_2="$(agent-browser --session "$SESSION" eval 'window.undertoneDebug.timerRemaining' | tail -1 | tr -d '"\r')"
awk -v a="$RESUME_1" -v b="$RESUME_2" 'BEGIN { exit !(b < a - 0.4) }' || {
  echo "Timer did not resume: first=$RESUME_1 second=$RESUME_2"
  exit 1
}

agent-browser --session "$SESSION" click "#playButton"
agent-browser --session "$SESSION" wait 450

node - "$OUT/interaction-state.json" "$TIMER_START" "$TIMER_MID" "$PAUSED_1" "$PAUSED_2" "$RESUME_1" "$RESUME_2" "$BREATH_START" "$BREATH_MID" <<'NODE'
const fs=require('node:fs');
const [file,...values]=process.argv.slice(2);
const [timerStart,timerMid,paused1,paused2,resume1,resume2,breathStart,breathMid]=values.map(Number);
fs.writeFileSync(file,JSON.stringify({timerStart,timerMid,paused1,paused2,resume1,resume2,breathStart,breathMid},null,2));
NODE

echo "==> Reduced motion stops the breathing frame loop"
agent-browser --session "$SESSION" eval 'window.undertoneDebug.setTimer(0); true' >/dev/null
agent-browser --session "$SESSION" set media reduced-motion
agent-browser --session "$SESSION" click '#playButton'
agent-browser --session "$SESSION" wait 300
agent-browser --session "$SESSION" eval '(()=>{if(window.undertoneDebug.breathingActive)throw Error("Breathing loop continues under reduced motion");if(document.querySelector("#breathLabel").textContent!=="Breathe at your own pace")throw Error("Reduced-motion breathing hint missing");return true})()' >/dev/null
audit_mouse_idle
agent-browser --session "$SESSION" eval '(() => {
  if (getComputedStyle(document.querySelector("#transportDock")).transitionDuration !== "0s")
    throw Error("Reduced motion still animates the dock");
  return true;
})()' >/dev/null
agent-browser --session "$SESSION" click '#playButton'

echo "Web E2E passed: WCAG 2.2 AA axe audits, timer lifecycle, and breathing motion."
