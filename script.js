// Limits: change these to match your sensors
const SENSORS = {
  temp:    {name:"Temperature", unit:"°C", min:0,  max:100, warn:v=>v>45, bad:v=>v>60},
  battery: {name:"Battery",     unit:"%",  min:0,  max:100, warn:v=>v<30, bad:v=>v<15},
  motion:  {name:"Motion",      unit:"g",  min:0,  max:5,   warn:v=>v>2,  bad:v=>v>3.5}
};
const LEVELS = ["Normal","Warning","Critical"];
const COLORS = ["#5cc8a1","#f0b44c","#ef6b6b"];
const $ = id => document.getElementById(id);
const history = {temp:[], battery:[], motion:[]};
const levels = {temp:0, battery:0, motion:0};
const events = [];
let paused = false, live = false, faultTicks = 0, battery = 95, lastData = Date.now();

function log(level, message){
  const time = new Date().toLocaleTimeString();
  events.push([time, level, message]);
  const row = $("log").insertRow(0);
  [time, level, message].forEach(t => row.insertCell().textContent = t);
  if ($("log").rows.length > 100) $("log").deleteRow(-1);
}

function draw(key){
  const c = $("chart-"+key), s = SENSORS[key], g = c.getContext("2d");
  c.width = c.clientWidth; c.height = c.clientHeight;
  g.strokeStyle = COLORS[levels[key]]; g.lineWidth = 2; g.beginPath();
  history[key].forEach((v,i) => {
    const x = i * c.width / 59;
    const y = c.height - 4 - (Math.min(Math.max(v,s.min),s.max)-s.min)/(s.max-s.min)*(c.height-8);
    i ? g.lineTo(x,y) : g.moveTo(x,y);
  });
  g.stroke();
}

function update(data){
  if (paused) return;
  // Validate every reading before showing it
  if (!data || !Object.keys(SENSORS).every(k => Number.isFinite(data[k]))) {
    log("Warning","Invalid data packet ignored"); return;
  }
  lastData = Date.now();
  for (const [key,s] of Object.entries(SENSORS)) {
    const v = data[key], level = s.bad(v) ? 2 : s.warn(v) ? 1 : 0;
    if (level !== levels[key]) log(LEVELS[level], `${s.name}: ${v.toFixed(1)} ${s.unit}`);
    levels[key] = level;
    history[key].push(v);
    if (history[key].length > 60) history[key].shift();
    $(key).textContent = `${v.toFixed(1)} ${s.unit}`;
    $("card-"+key).style.setProperty("--c", COLORS[level]);
    draw(key);
  }
  const worst = Math.max(...Object.values(levels));
  $("status").textContent = "System status: " + LEVELS[worst];
  $("status").style.setProperty("--c", COLORS[worst]);
}

setInterval(() => {
  if (paused) return;
  if (live) {
    if (Date.now() - lastData > 3000) {
      $("status").textContent = "No data from hardware";
      $("status").style.setProperty("--c", COLORS[1]);
    }
    return;
  }
  const fault = faultTicks > 0; if (fault) faultTicks--;
  battery = battery < 20 ? 95 : battery - 0.05;
  update({
    temp: (fault ? 66 : 32) + Math.random()*3,
    battery: fault ? 12 : battery,
    motion: (fault ? 3.8 : 0.9) + Math.random()*0.3
  });
}, 1000);

$("pause").onclick = e => { paused = !paused; e.target.textContent = paused ? "Resume" : "Pause"; };
$("fault").onclick = () => { if (!live) faultTicks = 5; };

$("export").onclick = () => {
  const csv = [["Time","Level","Message"], ...events].map(r => r.join(",")).join("\n");
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([csv], {type:"text/csv"}));
  a.download = "event-log.csv"; a.click();
};

// USB serial (Chrome or Edge). Send one JSON line per reading at 115200 baud:
// {"temp":31.5,"battery":87,"motion":1.02}
$("connect").onclick = async () => {
  if (!navigator.serial) return log("Warning","Use Chrome or Edge to connect hardware");
  try {
    const port = await navigator.serial.requestPort();
    await port.open({baudRate:115200});
    live = true; lastData = Date.now();
    $("source").textContent = "Source: USB hardware";
    log("Normal","Hardware connected");
    const decoder = new TextDecoder(), reader = port.readable.getReader();
    let buffer = "";
    while (true) {
      const {value, done} = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, {stream:true});
      const lines = buffer.split("\n"); buffer = lines.pop();
      for (const line of lines) {
        try { update(JSON.parse(line)); } catch { log("Warning","Unreadable line ignored"); }
      }
    }
  } catch (err) { log("Warning","Hardware connection failed: " + err.message); }
  live = false; $("source").textContent = "Source: simulated data";
};
log("Normal","Dashboard started");
